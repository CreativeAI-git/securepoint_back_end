import admin from 'firebase-admin';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

if (!admin.apps.length) {
  try {
    let serviceAccountPath = path.resolve(__dirname, '../firebase_secret.json');
    if (!fs.existsSync(serviceAccountPath) && process.env.FIREBASE_CREDENTIALS) {
      serviceAccountPath = path.resolve(process.env.FIREBASE_CREDENTIALS);
    }
    
    if (fs.existsSync(serviceAccountPath)) {
      const serviceAccount = require(serviceAccountPath);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      console.log(`[FirebaseAdmin] Initialized successfully for project: ${serviceAccount.project_id}`);
    } else {
      console.warn(`[FirebaseAdmin] Service account file not found at: ${serviceAccountPath}`);
    }
  } catch (err) {
    console.error('[FirebaseAdmin] Initialization error:', err);
  }
}

export default admin;
