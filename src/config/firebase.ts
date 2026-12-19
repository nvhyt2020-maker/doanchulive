import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

/**
 * Firebase configuration reads VITE_FIREBASE_* environment variables first
 * (recommended on Vercel), falling back to the project config supplied by the user.
 */
const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyBrJn7t4Hc8k-HJj1KndpTQ_ow6SUGunPk',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'gamedoanchupro.firebaseapp.com',
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || 'gamedoanchupro',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'gamedoanchupro.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '163750008004',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:163750008004:web:0d072c7417b5e9efeba591',
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-6NXN68NX48',
};

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let analyticsInstance: Analytics | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return app;
}

export function getFirebaseDb(): Firestore {
  if (!db) {
    db = getFirestore(getFirebaseApp());
  }
  return db;
}

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (analyticsInstance) return analyticsInstance;
  if (typeof window === 'undefined') return null;
  try {
    const supported = await isSupported();
    if (supported) {
      analyticsInstance = getAnalytics(getFirebaseApp());
    }
  } catch {
    // Ignore analytics errors in restricted browser sandboxes
  }
  return analyticsInstance;
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
