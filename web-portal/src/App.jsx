import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Toaster } from 'sonner';
import { Clock, Smartphone, LogOut, Loader2 } from 'lucide-react';
import { auth, db } from './firebase';

import Login from './pages/Login';
import AdminDashboard from './pages/AdminDashboard';
import ShopPortal from './pages/ShopPortal';
import PublicTrack from './pages/PublicTrack';

export default function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubProfile = null;
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        unsubProfile = onSnapshot(doc(db, 'users', currentUser.uid), (snap) => {
          setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null);
          setLoading(false);
        });
      } else {
        if (unsubProfile) unsubProfile();
        setProfile(null);
        setLoading(false);
      }
    });
    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <p className="text-sm font-medium">Loading SwiftDrop AU...</p>
      </div>
    );
  }

  if (user && profile && profile.status !== 'approved' && profile.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <Toaster position="top-right" richColors />
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-lg border border-slate-200 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
            <Clock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Account Pending Approval</h1>
          <p className="text-sm text-slate-600">
            Your <strong className="capitalize">{profile.role}</strong> application ({profile.email}) is waiting for Admin verification.
          </p>
          <button
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-medium transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors />
      <Routes>
        <Route path="/track/:orderId" element={<PublicTrack />} />
        <Route
          path="/login"
          element={
            !user ? (
              <Login />
            ) : profile?.role === 'admin' ? (
              <Navigate to="/admin" />
            ) : profile?.role === 'shop' ? (
              <Navigate to="/shop" />
            ) : (
              <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-lg text-center space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                    <Smartphone className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">Use the Mobile Driver App</h2>
                  <p className="text-sm text-slate-600">
                    Driver accounts operate on the SwiftDrop Driver mobile app (Expo Go).
                  </p>
                  <button
                    onClick={() => signOut(auth)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" /> Sign Out
                  </button>
                </div>
              </div>
            )
          }
        />
        <Route
          path="/admin"
          element={user && profile?.role === 'admin' ? <AdminDashboard profile={profile} /> : <Navigate to="/login" />}
        />
        <Route
          path="/shop"
          element={user && profile?.role === 'shop' ? <ShopPortal profile={profile} /> : <Navigate to="/login" />}
        />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  );
}