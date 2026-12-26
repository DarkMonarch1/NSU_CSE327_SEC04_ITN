'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Clock } from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { getPortalIdentityMeta } from '@/lib/dashboard-variant';
import type { BypassRule } from '@/types';
import { PortalAnimatedShell } from '@/components/portal/animated/PortalAnimatedShell';
import { mapAuditBadgeToTone } from '@/components/portal/animated/utils/portalTone';
import {
  PORTAL_EASE,
  PortalAnimatedNumber,
  PortalMotionCard,
  PortalSegmentedMeter,
  PortalSparkBars,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  CrestShieldIcon,
  PortalAuditIcon,
  PortalChairSealIcon,
  PortalRulesIcon,
} from '@/components/portal/animated/PortalCrestIcons';

const RULE_CATEGORIES: ReadonlyArray<'All' | BypassRule['category']> = [
  'All',
  'Standing',
  'Prerequisite',
  'Exam Load',
  'Capacity',
];

export function FacultyRulesAnimated() {
  const prefersReduced = useReducedMotion();
  const { bypassRules, toggleBypassRule, auditLog } = useSmartAdvisor();
  const { session } = useAuth();
  const identity = useMemo(() => getPortalIdentityMeta(session), [session]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | BypassRule['category']>('All');

  const enabledCount = useMemo(
    () => bypassRules.filter((rule) => rule.enabled).length,
    [bypassRules]
  );
  const totalCount = bypassRules.length;
  const coverageRatio = totalCount > 0 ? enabledCount / totalCount : 0;
  const coveragePct = coverageRatio * 100;

  const categoryCounts = useMemo(() => {
    const counts: Record<BypassRule['category'], { total: number; enabled: number }> = {
      Standing: { total: 0, enabled: 0 },
      Prerequisite: { total: 0, enabled: 0 },
      'Exam Load': { total: 0, enabled: 0 },
      Capacity: { total: 0, enabled: 0 },
    };
    for (const rule of bypassRules) {
      counts[rule.category].total += 1;
      if (rule.enabled) counts[rule.category].enabled += 1;
    }
    return counts;
  }, [bypassRules]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRules = useMemo(() => {
    return bypassRules.filter((rule) => {
      if (selectedCategory !== 'All' && rule.category !== selectedCategory) {
        return false;
      }
      if (!normalizedQuery) return true;
      return [rule.code, rule.title, rule.description, rule.category, rule.lastUpdated]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [bypassRules, selectedCategory, normalizedQuery]);

  const policyAuditEntries = useMemo(() => {
    const ruleSpecific = auditLog.filter(
      (entry) =>
        entry.action === 'Rule Activated' ||
        entry.action === 'Rule Suspended' ||
        entry.actor.toLowerCase().includes('senate') ||
        entry.actor.toLowerCase().includes('committee')
    );
    return (ruleSpecific.length > 0 ? ruleSpecific : auditLog).slice(0, 6);
  }, [auditLog]);

  return (
    <PortalAnimatedShell
      portalKind="faculty"
      activeNav="rules"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search rule code, title, or category…"
    >
      {/* Streamlined Governance Coverage Header — single source of coverage truth */}
      <PortalMotionCard
        className={`portal-card ${identity.isChair ? 'chair-frame' : ''}`}
        delay={0}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            className="portal-drawer-icon"
            style={{ width: 38, height: 38 }}
            aria-hidden="true"
          >
            {identity.isChair ? <PortalChairSealIcon size={18} /> : <PortalRulesIcon size={18} />}
          </span>
          <div>
            <h1 className="portal-hero-title">Bypass Rules &amp; Standing Exceptions</h1>
            <p className="crest-subtle" style={{ fontSize: '0.875rem', marginTop: 2 }}>
              Automated Academic Senate waiver policies
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Policy Coverage Meter (slender 40 ticks + spring category tabs) */}
          <div
            className="lg:col-span-7 portal-card pocket"
            style={{ padding: '16px 18px', gap: 12 }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div className="portal-kpi-label">Active Policy Coverage</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
                  <span className="portal-kpi-value accent">
                    <PortalAnimatedNumber value={enabledCount} /> /{' '}
                    <PortalAnimatedNumber value={totalCount} />
                  </span>
                  <span
                    className="crest-mono"
                    style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--c-text-2)' }}
                  >
                    <PortalAnimatedNumber value={coveragePct} decimals={1} suffix="% enabled" />
                  </span>
                </div>
              </div>

              <PortalSparkBars ratio={coverageRatio} tone="accent" bars={6} />
            </div>

            <PortalSegmentedMeter
              ratio={coverageRatio}
              tickCount={40}
              tone={enabledCount === 0 ? 'warn' : 'accent'}
            />

            <div
              className="crest-seg-tabs"
              role="tablist"
              aria-label="Filter rules by category"
              style={{ width: 'fit-content', maxWidth: '100%', overflowX: 'auto' }}
            >
              {RULE_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                const count =
                  category === 'All' ? totalCount : categoryCounts[category].total;
                const activeInCategory =
                  category === 'All' ? enabledCount : categoryCounts[category].enabled;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(category)}
                    className={`crest-seg-tab compact ${active ? 'active' : ''}`}
                  >
                    {active && (
                      <motion.span
                        layoutId="rules-category-pill"
                        className="crest-seg-pill"
                        transition={{ type: 'spring', duration: 0.34, bounce: 0 }}
                      />
                    )}
                    <span className="crest-seg-lbl">
                      <span>{category}</span>
                      <span className="crest-tabular" style={{ opacity: 0.85 }}>
                        {activeInCategory}/{count}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Concise Governance Brief (zero duplicate count pills) */}
          <div
            className="lg:col-span-5 portal-card pocket"
            style={{ padding: '16px 18px', justifyContent: 'center', gap: 8 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CrestShieldIcon size={18} />
              <h2 className="crest-card-title" style={{ fontSize: '0.9375rem' }}>
                Autonomous Exception Governance
              </h2>
            </div>
            <p
              style={{
                margin: 0,
                fontSize: '0.875rem',
                color: 'var(--c-text-2)',
                lineHeight: 1.55,
              }}
            >
              Enabled directives let the SmartAdvisor engine grant standing waivers for eligible
              seniors automatically without manual queue review.
            </p>
          </div>
        </div>
      </PortalMotionCard>

      {/* Interactive Policy Cards Grid — single clear animated switch (zero duplicate status pill) */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="crest-card-head">
          <h2 className="crest-card-title">Standing Governance Policies</h2>
          <span className="portal-badge info crest-tabular">
            {filteredRules.length} of {totalCount}
          </span>
        </div>

        {filteredRules.length === 0 ? (
          <div className="portal-card pocket" style={{ padding: 28, alignItems: 'center' }}>
            <p className="crest-subtle" style={{ fontSize: '0.875rem' }}>
              No bypass rules match your search or category filter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            {filteredRules.map((rule, idx) => (
              <PortalMotionCard
                key={rule.id}
                as="article"
                className="portal-card"
                delay={idx * 0.04}
                hoverLift
                style={{
                  padding: '18px 20px',
                  justifyContent: 'space-between',
                  gap: 14,
                  borderColor: rule.enabled ? 'var(--p-accent-border)' : 'var(--c-border)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span
                      className={`portal-badge crest-mono ${rule.enabled ? 'accent' : 'info'}`}
                    >
                      {rule.code}
                    </span>
                    <span className="portal-badge info">{rule.category}</span>
                  </div>

                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontFamily: 'var(--v5-font-display)',
                        fontSize: '1.0625rem',
                        fontWeight: 600,
                        color: 'var(--c-text)',
                      }}
                    >
                      {rule.title}
                    </h3>
                    <p
                      style={{
                        margin: '6px 0 0',
                        fontSize: '0.875rem',
                        color: 'var(--c-text-2)',
                        lineHeight: 1.5,
                      }}
                    >
                      {rule.description}
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                    paddingTop: 12,
                    borderTop: '1px solid var(--c-border)',
                  }}
                >
                  <span
                    className="crest-mono"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.8125rem',
                      color: 'var(--c-text-2)',
                    }}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {rule.lastUpdated}
                  </span>

                  <motion.button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled}
                    aria-label={`${rule.enabled ? 'Suspend' : 'Enable'} ${rule.code}: ${rule.title}`}
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    onClick={() => toggleBypassRule(rule.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '4px 12px 4px 6px',
                      borderRadius: 9999,
                      border: `1px solid ${
                        rule.enabled ? 'var(--p-accent-border)' : 'var(--c-border-strong)'
                      }`,
                      background: rule.enabled ? 'var(--p-accent-soft)' : 'var(--c-pocket)',
                      color: rule.enabled ? 'var(--p-accent-tx)' : 'var(--c-text-2)',
                      fontFamily: 'var(--v5-font-body)',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'background-color 160ms ease-out, border-color 160ms ease-out, color 160ms ease-out',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'relative',
                        width: 46,
                        height: 26,
                        borderRadius: 9999,
                        background: rule.enabled
                          ? 'var(--p-accent)'
                          : 'var(--c-border-strong)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: 3,
                        transition: 'background-color 160ms ease-out',
                      }}
                    >
                      <motion.span
                        animate={{ x: rule.enabled ? 20 : 0 }}
                        transition={{ type: 'spring', duration: 0.28, bounce: 0 }}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 9999,
                          background: rule.enabled ? 'var(--p-accent-on)' : 'var(--c-card)',
                          boxShadow: '0 1px 3px rgba(2, 8, 23, 0.25)',
                        }}
                      />
                    </span>
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={rule.enabled ? 'enabled' : 'suspended'}
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                        transition={{ duration: 0.16, ease: PORTAL_EASE }}
                      >
                        {rule.enabled ? 'Enabled' : 'Suspended'}
                      </motion.span>
                    </AnimatePresence>
                  </motion.button>
                </div>
              </PortalMotionCard>
            ))}
          </div>
        )}
      </section>

      {/* Live Policy Audit Strip */}
      <PortalMotionCard delay={0.1}>
        <div className="crest-card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PortalAuditIcon size={18} />
            <h2 className="crest-card-title">Policy Audit Trail</h2>
          </div>
          <span className="portal-badge info crest-tabular">
            {policyAuditEntries.length} recent
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 min-w-0">
          {policyAuditEntries.map((entry, idx) => {
            const tone = mapAuditBadgeToTone(entry.badgeType);
            return (
              <motion.div
                key={entry.id}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03, ease: PORTAL_EASE }}
                className="portal-tile"
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className={`portal-badge ${tone}`}>{entry.action}</span>
                  <span
                    className="crest-mono"
                    style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)' }}
                  >
                    {entry.timestamp}
                  </span>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--c-text)',
                    lineHeight: 1.45,
                  }}
                >
                  {entry.details}
                </p>
                <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--c-text-2)' }}>
                  {entry.actor}
                </span>
              </motion.div>
            );
          })}
        </div>
      </PortalMotionCard>
    </PortalAnimatedShell>
  );
}
