import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyB_BYPXJA_riOZWvbcK75Rwhm-lwFaeY9g",
  authDomain: "swiftdrop-au.firebaseapp.com",
  projectId: "swiftdrop-au",
  storageBucket: "swiftdrop-au.firebasestorage.app",
  messagingSenderId: "25147983742",
  appId: "1:25147983742:web:1d854b8ce86b3ee0d8952f",
  measurementId: "G-VM6MQWWV0B"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
