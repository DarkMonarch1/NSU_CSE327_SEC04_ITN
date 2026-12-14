import './config/env';
import dotenv from 'dotenv';
import { appPromise } from './app';

dotenv.config();

const PORT = process.env.PORT || 4000;

appPromise.then((app) => {
  app.listen(PORT, () => {
    console.log(`[SmartAdvisor API] Server listening on port ${PORT}`);
  });
});
