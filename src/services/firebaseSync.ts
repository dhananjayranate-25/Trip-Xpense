import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  type Auth,
} from 'firebase/auth';
import { getFirestore, doc, setDoc, serverTimestamp, type Firestore } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL, type FirebaseStorage } from 'firebase/storage';
import { getDb } from '../db/indexedDb';
import { isSupabaseConfigured, syncWithSupabase } from './supabaseSync';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

export function getFirebaseServices(): {
  configured: boolean;
  auth: Auth | null;
  firestore: Firestore | null;
  storage: FirebaseStorage | null;
} {
  if (!isFirebaseConfigured()) {
    return { configured: false, auth: null, firestore: null, storage: null };
  }
  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    storage = getStorage(app);
  }
  return { configured: true, auth, firestore: db, storage };
}

export async function firebaseSignInEmail(email: string, password: string) {
  const { auth } = getFirebaseServices();
  if (!auth) throw new Error('Firebase is not configured.');
  return signInWithEmailAndPassword(auth, email, password);
}

export async function firebaseSignUpEmail(email: string, password: string) {
  const { auth } = getFirebaseServices();
  if (!auth) throw new Error('Firebase is not configured.');
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function firebaseSignInGoogle() {
  const { auth } = getFirebaseServices();
  if (!auth) throw new Error('Firebase is not configured.');
  const provider = new GoogleAuthProvider();
  return signInWithPopup(auth, provider);
}

export async function firebaseResetPassword(email: string) {
  const { auth } = getFirebaseServices();
  if (!auth) throw new Error('Firebase is not configured.');
  return sendPasswordResetEmail(auth, email);
}

export async function firebaseSignOut() {
  const { auth } = getFirebaseServices();
  if (auth) await signOut(auth);
}

export interface SyncResult {
  status: 'saved_locally' | 'sync_pending' | 'synced' | 'sync_failed';
  syncedCount: number;
  failedCount: number;
  pendingCount: number;
  message: string;
}

export async function syncPendingQueue(isOnline: boolean): Promise<SyncResult> {
  if (isSupabaseConfigured()) {
    const res = await syncWithSupabase(isOnline);
    return {
      status: res.status,
      syncedCount: res.pushedCount + res.pulledCount,
      failedCount: res.failedCount,
      pendingCount: res.pendingCount,
      message: res.message,
    };
  }

  const idb = await getDb();
  const queue = await idb.getAll('sync_queue');
  const pending = queue.filter((q) => q.status === 'pending' || q.status === 'failed');

  const { configured, auth, firestore, storage } = getFirebaseServices();
  if (!configured || !firestore) {
    return {
      status: 'saved_locally',
      syncedCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: 'Saved locally in IndexedDB. Add Firebase env config to enable Cloud Sync.',
    };
  }

  if (!isOnline) {
    return {
      status: 'sync_pending',
      syncedCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: `Offline. ${pending.length} changes queued in IndexedDB.`,
    };
  }

  const user = auth?.currentUser;
  if (!user) {
    return {
      status: 'sync_pending',
      syncedCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: 'Sign in with Firebase to synchronize queued changes.',
    };
  }

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    if (item.retryCount >= 5) {
      failed++;
      continue;
    }

    await idb.put('sync_queue', { ...item, status: 'syncing', updatedAt: Date.now() });
    try {
      const targetRef = item.tripId
        ? doc(firestore, 'trips', item.tripId, item.entityType, item.entityId)
        : doc(firestore, item.entityType, item.entityId);

      await setDoc(
        targetRef,
        {
          ...item.payload,
          updatedBy: user.uid,
          syncedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await idb.put('sync_queue', {
        ...item,
        status: 'synced',
        lastError: undefined,
        updatedAt: Date.now(),
      });
      synced++;
    } catch (err) {
      failed++;
      await idb.put('sync_queue', {
        ...item,
        status: 'failed',
        retryCount: item.retryCount + 1,
        lastError: err instanceof Error ? err.message : String(err),
        updatedAt: Date.now(),
      });
    }
  }

  // Upload local receipts to Firebase Storage
  if (storage) {
    const receipts = await idb.getAll('receipts');
    for (const r of receipts) {
      if (r.isDeleted || r.uploadStatus === 'uploaded' || !r.dataBlob) continue;
      try {
        const storageRef = ref(storage, `trips/${r.tripId}/receipts/${r.id}_${r.fileName}`);
        await uploadBytes(storageRef, r.dataBlob);
        const url = await getDownloadURL(storageRef);
        await idb.put('receipts', {
          ...r,
          remoteUrl: url,
          uploadStatus: 'uploaded',
          updatedAt: Date.now(),
        });
      } catch {
        // Keep local receipt safely in IndexedDB for next retry
      }
    }
  }

  const remaining = (await idb.getAll('sync_queue')).filter(
    (q) => q.status === 'pending' || q.status === 'failed'
  ).length;

  return {
    status: failed > 0 ? 'sync_failed' : 'synced',
    syncedCount: synced,
    failedCount: failed,
    pendingCount: remaining,
    message:
      failed > 0
        ? `Synced ${synced} items, ${failed} failed (queued for retry).`
        : `Synchronized ${synced} items to Cloud Firestore.`,
  };
}
