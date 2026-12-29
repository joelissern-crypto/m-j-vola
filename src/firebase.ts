import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager 
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC7KYzJfvkp_atBqlwymDIHCfgeiYucWTQ",
  authDomain: "mjpilote-6d88a.firebaseapp.com",
  projectId: "mjpilote-6d88a",
  storageBucket: "mjpilote-6d88a.firebasestorage.app",
  messagingSenderId: "675101219330",
  appId: "1:675101219330:web:c58db2d7a58f36d4de651b",
  measurementId: "G-F49XBX7F0F"
};

const app = initializeApp(firebaseConfig);

// Authentification pour vous et votre mari
export const auth = getAuth(app);

// Base de données Firestore avec mémoire hors ligne activée
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});
