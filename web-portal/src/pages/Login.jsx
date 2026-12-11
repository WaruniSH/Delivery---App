import { useState } from 'react';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Truck, Store, Search, ArrowRight, ShieldCheck } from 'lucide-react';
import { auth, db } from '../firebase';

export default function Login() {
  const [isRegister, setIsRegister] = useState(false);
  const [role, setRole] = useState('shop');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [abn, setAbn] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [trackCode, setTrackCode] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, 'users', cred.user.uid), {
          name,
          email,
          role,
          status: 'pending_approval',
          address: role === 'shop' ? address : '',
          abn,
          isOnline: false,
          createdAt: serverTimestamp(),
        });
        toast.success('Application submitted! Waiting for Admin approval.');
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        toast.success('Signed in successfully.');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">SwiftDrop AU</h1>
            <p className="text-xs text-slate-500">
              {isRegister ? 'Apply as a Partner Shop or Delivery Driver' : 'Sign in to your operations portal'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {isRegister && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRole('shop')}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                    role === 'shop'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Store className="w-4 h-4" /> Partner Shop
                </button>
                <button
                  type="button"
                  onClick={() => setRole('driver')}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                    role === 'driver'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Truck className="w-4 h-4" /> Driver
                </button>
              </div>
              <input
                required
                placeholder={role === 'shop' ? 'Shop Name (e.g. Petbarn Bayswater)' : 'Full Name'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {role === 'shop' && (
                <input
                  required
                  placeholder="Store Pickup Address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
              <input
                required
                placeholder="Australian ABN (11 digits)"
                value={abn}
                onChange={(e) => setAbn(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </>
          )}

          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Please wait...' : isRegister ? 'Submit Application' : 'Sign In'}
            {!busy && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <button
          onClick={() => setIsRegister(!isRegister)}
          className="w-full text-center text-xs font-medium text-blue-600 hover:underline cursor-pointer"
        >
          {isRegister ? 'Already have an account? Sign In' : 'New Shop or Driver? Apply here'}
        </button>

        <div className="pt-4 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-emerald-600" /> Customer Parcel Tracking
          </p>
          <div className="flex gap-2">
            <input
              placeholder="Enter Order ID"
              value={trackCode}
              onChange={(e) => setTrackCode(e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              onClick={() => trackCode && navigate(`/track/${trackCode.trim()}`)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              Track
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5" /> Secured by Firebase Role-Based Access
        </div>
      </div>
    </div>
  );
}