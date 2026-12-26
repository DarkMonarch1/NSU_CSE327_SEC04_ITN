'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ShieldAlert, X } from 'lucide-react';
import { useEscapeClose } from '@/components/portal/animated/hooks/usePortalShellHooks';
import {
  PORTAL_EASE,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';

export interface EmergencySectionPayload {
  faculty: string;
  days: 'MW' | 'ST' | 'RA';
  room: string;
  timeSlot: string;
  capacity: number;
}

export interface AdminEmergencySectionModalProps {
  open: boolean;
  courseCode: string;
  onClose: () => void;
  onSubmit: (courseCode: string, payload: EmergencySectionPayload) => void;
}

export function AdminEmergencySectionModal({
  open,
  courseCode,
  onClose,
  onSubmit,
}: AdminEmergencySectionModalProps) {
  const prefersReduced = useReducedMotion();
  const [faculty, setFaculty] = useState('Mr. Tanvir Rahman');
  const [days, setDays] = useState<'MW' | 'ST' | 'RA'>('MW');
  const [room, setRoom] = useState('LIB 608');
  const [timeSlot, setTimeSlot] = useState('04:20 PM - 05:50 PM');
  const [error, setError] = useState<string | null>(null);

  useEscapeClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    setFaculty('Mr. Tanvir Rahman');
    setDays('MW');
    setRoom('LIB 608');
    setTimeSlot('04:20 PM - 05:50 PM');
    setError(null);
  }, [open, courseCode]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedFaculty = faculty.trim();
    const trimmedRoom = room.trim();
    const trimmedSlot = timeSlot.trim();

    if (!trimmedFaculty) {
      setError('Faculty In-Charge is required.');
      return;
    }
    if (!trimmedRoom) {
      setError('Room Assignment is required.');
      return;
    }
    if (!trimmedSlot) {
      setError('Time Slot is required.');
      return;
    }

    setError(null);
    onSubmit(courseCode, {
      faculty: trimmedFaculty,
      days,
      room: trimmedRoom,
      timeSlot: trimmedSlot,
      capacity: 40,
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="portal-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: PORTAL_EASE }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="emergency-modal-title"
            className="portal-modal"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.99, y: 6 }}
            transition={{ duration: 0.2, ease: PORTAL_EASE }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="portal-modal-head">
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className="portal-drawer-icon"
                  style={{
                    background: 'var(--c-bad-bg)',
                    borderColor: 'rgba(142, 43, 32, 0.3)',
                    color: 'var(--c-bad-tx)',
                  }}
                >
                  <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 id="emergency-modal-title" className="crest-card-title">
                    Provision Emergency Section
                  </h2>
                  <p className="crest-subtle crest-mono mt-0.5">
                    {courseCode} · Section 05 (+40 seats)
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="crest-circle-btn"
                aria-label="Close emergency section modal"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              <p className="crest-subtle">
                Allocating Section 05 adds 40 emergency seats immediately and updates the shortage
                deficit.
              </p>

              {error && (
                <div className="crest-banner error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text)' }}>
                  Faculty In-Charge
                </span>
                <input
                  type="text"
                  value={faculty}
                  onChange={(event) => {
                    setFaculty(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Mr. Tanvir Rahman"
                  className="crest-native w-full"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text)' }}>
                    Days Pattern
                  </span>
                  <select
                    value={days}
                    onChange={(event) => setDays(event.target.value as 'MW' | 'ST' | 'RA')}
                    className="crest-native w-full"
                  >
                    <option value="MW">MW (Mon/Wed)</option>
                    <option value="ST">ST (Sun/Tue)</option>
                    <option value="RA">RA (Thu/Sat)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text)' }}>
                    Room Assignment
                  </span>
                  <input
                    type="text"
                    value={room}
                    onChange={(event) => {
                      setRoom(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="e.g. LIB 608"
                    className="crest-native crest-mono w-full"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text)' }}>
                  Time Slot
                </span>
                <input
                  type="text"
                  value={timeSlot}
                  onChange={(event) => {
                    setTimeSlot(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. 04:20 PM - 05:50 PM"
                  className="crest-native crest-mono w-full"
                />
              </label>

              <div className="portal-modal-foot">
                <PortalTactileButton variant="soft" onClick={onClose}>
                  Cancel
                </PortalTactileButton>
                <PortalTactileButton type="submit" variant="danger">
                  Deploy Section 05 (+40 Seats)
                </PortalTactileButton>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
