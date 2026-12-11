import { useEffect, useMemo, useState } from 'react';
import { collection, addDoc, query, where, onSnapshot, serverTimestamp, doc, updateDoc } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import Barcode from 'react-barcode';
import {
  Store, LogOut, Send, Copy, Package, MapPin, ShieldAlert,
  ExternalLink, Printer, X, Image as ImageIcon, Calendar, ArrowUpDown, Filter, Route, Palette
} from 'lucide-react';
import { auth, db } from '../firebase';

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-800',
  assigned: 'bg-blue-100 text-blue-800',
  picked_up: 'bg-purple-100 text-purple-800',
  delivered: 'bg-emerald-100 text-emerald-800',
  return_to_sender: 'bg-red-100 text-red-800',
};

const STATUS_PRIORITY = {
  pending: 1,
  assigned: 2,
  picked_up: 3,
  return_to_sender: 4,
  delivered: 5,
};

function getOrderDate(order) {
  if (!order.createdAt) return new Date(0);
  if (typeof order.createdAt.toDate === 'function') return order.createdAt.toDate();
  return new Date(order.createdAt);
}

function getFallbackRoadKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const straightKm = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((straightKm * 1.25).toFixed(1));
}

async function geocodeAddress(address) {
  if (!address || address.trim().length < 3) return null;
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&lat=-37.8136&lon=144.9631&limit=1`;
    const res = await fetch(url);
    const data = await res.json();
    const coords = data.features?.[0]?.geometry?.coordinates;
    if (coords && coords.length === 2) return { lon: coords[0], lat: coords[1] };
  } catch {}
  return null;
}

// Compress uploaded store logo/banner to lightweight Base64 for free Spark plan storage
function compressImageFile(file, maxWidth) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function ShopPortal({ profile }) {
  const [orders, setOrders] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [itemsDescription, setItemsDescription] = useState('');
  const [weightKg, setWeightKg] = useState('5');
  const [requiresId, setRequiresId] = useState(false);

  // Address autocomplete + dynamic distance states
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [pickupCoords, setPickupCoords] = useState(null);
  const [dropoffCoords, setDropoffCoords] = useState(null);
  const [distanceKm, setDistanceKm] = useState(null);
  const [calculatingDist, setCalculatingDist] = useState(false);

  // Modals
  const [labelOrder, setLabelOrder] = useState(null);
  const [podOrder, setPodOrder] = useState(null);
  const [brandingOpen, setBrandingOpen] = useState(false);

  // Tabs, Filters & Sorting
  const [viewTab, setViewTab] = useState('current');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [sortBy, setSortBy] = useState('status_priority');

  const w = Number(weightKg) || 1;
  const heavySurcharge = w >= 20 ? 6.0 : 0;
  const estimatedFee = useMemo(() => {
    if (distanceKm === null) return Number((16.0 + heavySurcharge).toFixed(2));
    const raw = 8.0 + distanceKm * 1.5 + heavySurcharge;
    return Number(Math.max(12.0, raw).toFixed(2));
  }, [distanceKm, heavySurcharge]);

  const estimatedDriverPayout = Number((estimatedFee * 0.8).toFixed(2));

  useEffect(() => {
    const q = query(collection(db, 'orders'), where('shopId', '==', profile.id));
    return onSnapshot(q, (snap) => {
      setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [profile.id]);

  useEffect(() => {
    let active = true;
    const loadPickupCoords = async () => {
      const coords = await geocodeAddress(profile.address);
      if (active && coords) setPickupCoords(coords);
    };
    loadPickupCoords();
    return () => { active = false; };
  }, [profile.address]);

  useEffect(() => {
    const queryText = dropoffAddress.trim();
    if (!showSuggestions || queryText.length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(queryText)}&lat=-37.8136&lon=144.9631&limit=5`;
        const res = await fetch(url);
        const data = await res.json();
        const seen = new Set();
        const formatted = (data.features || [])
          .filter((f) => !f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'AU')
          .map((f) => {
            const p = f.properties;
            const street = [p.housenumber, p.street || p.name].filter(Boolean).join(' ');
            const suburb = p.district || p.city || p.locality || '';
            const state = p.state || '';
            const postcode = p.postcode || '';
            const label = [street, suburb, state, postcode].filter(Boolean).join(', ');
            const [lon, lat] = f.geometry?.coordinates || [];
            return { label, lat, lon };
          })
          .filter((item) => {
            if (!item.label || seen.has(item.label)) return false;
            seen.add(item.label);
            return true;
          });
        setSuggestions(formatted);
      } catch {
        setSuggestions([]);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [dropoffAddress, showSuggestions]);

  useEffect(() => {
    if (!pickupCoords || !dropoffCoords) {
      setDistanceKm(null);
      return;
    }

    let cancelled = false;
    const calcRoute = async () => {
      setCalculatingDist(true);
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${pickupCoords.lon},${pickupCoords.lat};${dropoffCoords.lon},${dropoffCoords.lat}?overview=false`;
        const res = await fetch(url);
        const data = await res.json();
        const meters = data.routes?.[0]?.distance;
        if (!cancelled) {
          if (typeof meters === 'number') {
            setDistanceKm(Number((meters / 1000).toFixed(1)));
          } else {
            setDistanceKm(getFallbackRoadKm(pickupCoords.lat, pickupCoords.lon, dropoffCoords.lat, dropoffCoords.lon));
          }
        }
      } catch {
        if (!cancelled) {
          setDistanceKm(getFallbackRoadKm(pickupCoords.lat, pickupCoords.lon, dropoffCoords.lat, dropoffCoords.lon));
        }
      } finally {
        if (!cancelled) setCalculatingDist(false);
      }
    };

    calcRoute();
    return () => { cancelled = true; };
  }, [pickupCoords, dropoffCoords]);

  const handleBrandingUpload = async (field, file, maxWidth) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, maxWidth);
      await updateDoc(doc(db, 'users', profile.id), { [field]: compressed });
      toast.success(field === 'logoUrl' ? 'Shop logo updated!' : 'Store wallpaper updated!');
    } catch (err) {
      toast.error('Upload failed: ' + err.message);
    }
  };

  const currentCount = orders.filter((o) => ['pending', 'assigned', 'picked_up'].includes(o.status)).length;
  const historyCount = orders.filter((o) => ['delivered', 'return_to_sender'].includes(o.status)).length;

  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    return orders
      .filter((o) => {
        if (viewTab === 'current' && !['pending', 'assigned', 'picked_up'].includes(o.status)) return false;
        if (viewTab === 'history' && !['delivered', 'return_to_sender'].includes(o.status)) return false;
        if (statusFilter !== 'all' && o.status !== statusFilter) return false;

        const d = getOrderDate(o);
        if (dateFilter === 'today' && d < startOfToday) return false;
        if (dateFilter === 'week' && d < sevenDaysAgo) return false;
        if (dateFilter === 'month' && d < thirtyDaysAgo) return false;

        return true;
      })
      .sort((a, b) => {
        const timeA = getOrderDate(a).getTime();
        const timeB = getOrderDate(b).getTime();
        if (sortBy === 'date_desc') return timeB - timeA;
        if (sortBy === 'date_asc') return timeA - timeB;
        const prioA = STATUS_PRIORITY[a.status] || 99;
        const prioB = STATUS_PRIORITY[b.status] || 99;
        if (prioA !== prioB) return prioA - prioB;
        return timeB - timeA;
      });
  }, [orders, viewTab, statusFilter, dateFilter, sortBy]);

  const createOrder = async (e) => {
    e.preventDefault();
    let finalDistanceKm = distanceKm;
    let finalFee = estimatedFee;

    if (finalDistanceKm === null && pickupCoords && dropoffAddress.trim().length >= 3) {
      const coords = await geocodeAddress(dropoffAddress);
      if (coords) {
        finalDistanceKm = getFallbackRoadKm(pickupCoords.lat, pickupCoords.lon, coords.lat, coords.lon);
        finalFee = Number(Math.max(12.0, 8.0 + finalDistanceKm * 1.5 + heavySurcharge).toFixed(2));
      }
    }

    const finalPayout = Number((finalFee * 0.8).toFixed(2));
    const barcode = `SD-${Date.now().toString().slice(-6)}-PKG`;

    await addDoc(collection(db, 'orders'), {
      shopId: profile.id,
      shopName: profile.name,
      pickupAddress: profile.address || 'Store Pickup',
      pickupCoords: pickupCoords || null,
      customerName,
      customerPhone,
      dropoffAddress,
      itemsDescription,
      weightKg: w,
      requiresId,
      barcode,
      distanceKm: finalDistanceKm,
      totalFee: finalFee,
      driverPayout: finalPayout,
      status: 'pending',
      driverId: null,
      driverName: null,
      createdAt: serverTimestamp(),
    });
    toast.success(`Order dispatched! ${finalDistanceKm ? `${finalDistanceKm} km • ` : ''}$${finalFee.toFixed(2)} AUD`);
    setCustomerName('');
    setCustomerPhone('');
    setDropoffAddress('');
    setDropoffCoords(null);
    setDistanceKm(null);
    setItemsDescription('');
    setSuggestions([]);
    setShowSuggestions(false);
    setViewTab('current');
  };

  const copyTrackingLink = (orderId) => {
    const url = `${window.location.origin}/track/${orderId}`;
    navigator.clipboard.writeText(url);
    toast.success('Customer tracking link copied to clipboard!');
  };

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Store Hero Header with Optional Wallpaper & Logo */}
      <header
        className="relative bg-slate-900 text-white px-6 py-7 shadow-md print:hidden bg-cover bg-center"
        style={
          profile.bannerUrl
            ? { backgroundImage: `linear-gradient(to right, rgba(15,23,42,0.88), rgba(15,23,42,0.6)), url(${profile.bannerUrl})` }
            : undefined
        }
      >
        <div className="max-w-6xl mx-auto flex flex-wrap justify-between items-center gap-4">
          <div className="flex items-center gap-4">
            {profile.logoUrl ? (
              <img
                src={profile.logoUrl}
                alt={profile.name}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-white/80 shadow-md bg-white"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md">
                <Store className="w-7 h-7" />
              </div>
            )}
            <div>
              <h1 className="font-extrabold text-xl tracking-tight leading-tight">{profile.name}</h1>
              <p className="text-xs text-slate-300 flex items-center gap-1 mt-1">
                <MapPin className="w-3.5 h-3.5 text-blue-400" /> {profile.address || 'Partner Shop Portal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setBrandingOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white rounded-xl text-sm font-medium transition cursor-pointer border border-white/20"
            >
              <Palette className="w-4 h-4" /> Store Branding
            </button>
            <button
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-medium transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 grid md:grid-cols-3 gap-6 print:hidden">
        {/* Booking Form */}
        <form onSubmit={createOrder} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4 h-fit">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-600" /> Book a Driver
            </h2>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700">
              ${estimatedFee.toFixed(2)} AUD
            </span>
          </div>

          <input required placeholder="Customer Name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <input required placeholder="Customer Mobile" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />

          <div className="relative">
            <input
              required
              placeholder="Drop-off Address (start typing e.g. 24 Pep...)"
              value={dropoffAddress}
              onChange={(e) => {
                setDropoffAddress(e.target.value);
                setDropoffCoords(null);
                setDistanceKm(null);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {showSuggestions && suggestions.length > 0 && (
              <ul className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                {suggestions.map((item, idx) => (
                  <li
                    key={idx}
                    onMouseDown={() => {
                      setDropoffAddress(item.label);
                      if (item.lat && item.lon) setDropoffCoords({ lat: item.lat, lon: item.lon });
                      setSuggestions([]);
                      setShowSuggestions(false);
                    }}
                    className="px-3.5 py-2.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer flex items-center gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
            <div className="flex justify-between items-center text-slate-700">
              <span className="flex items-center gap-1.5 font-semibold">
                <Route className="w-3.5 h-3.5 text-blue-600" /> Driving Distance:
              </span>
              <span className="font-bold">
                {calculatingDist ? 'Calculating...' : distanceKm !== null ? `${distanceKm} km` : 'Select address'}
              </span>
            </div>
            <div className="flex justify-between items-center text-emerald-700">
              <span className="font-medium">Driver Payout (80%):</span>
              <span className="font-bold">${estimatedDriverPayout.toFixed(2)} AUD</span>
            </div>
          </div>

          <input required placeholder="Items (e.g. 2x 15kg Dog Food)" value={itemsDescription} onChange={(e) => setItemsDescription(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <input type="number" min="1" required placeholder="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />

          <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer">
            <input type="checkbox" checked={requiresId} onChange={(e) => setRequiresId(e.target.checked)} />
            <ShieldAlert className="w-4 h-4 text-red-500 shrink-0" />
            <span>Requires 18+ ID Check (RSA / Alcohol)</span>
          </label>

          <button type="submit" className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer">
            <Send className="w-4 h-4" /> Dispatch to Drivers
          </button>
        </form>

        {/* Deliveries List */}
        <div className="md:col-span-2 space-y-4">
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => { setViewTab('current'); setStatusFilter('all'); }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  viewTab === 'current' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Current Deliveries ({currentCount})
              </button>
              <button
                onClick={() => { setViewTab('history'); setStatusFilter('all'); }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  viewTab === 'history' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Delivery History ({historyCount})
              </button>
              <button
                onClick={() => { setViewTab('all'); setStatusFilter('all'); }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  viewTab === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All ({orders.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white">
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="assigned">Assigned</option>
                  <option value="picked_up">Picked Up</option>
                  <option value="delivered">Delivered</option>
                  <option value="return_to_sender">Return to Sender</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white">
                  <option value="all">All Dates</option>
                  <option value="today">Today</option>
                  <option value="week">Last 7 Days</option>
                  <option value="month">Last 30 Days</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white">
                  <option value="status_priority">Active First (Delivered Bottom)</option>
                  <option value="date_desc">Date: Newest First</option>
                  <option value="date_asc">Date: Oldest First</option>
                </select>
              </div>
            </div>
          </div>

          {filteredOrders.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
              No deliveries match your selected tab or filters.
            </div>
          )}

          {filteredOrders.map((o) => {
            const createdDate = getOrderDate(o);
            return (
              <div key={o.id} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-3">
                <div className="flex flex-wrap justify-between items-start gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-slate-500">
                      #{o.id.slice(0, 8)} • {createdDate.getTime() > 0 ? createdDate.toLocaleDateString() : '—'} • Barcode: <strong className="text-slate-800">{o.barcode || 'N/A'}</strong>
                    </div>
                    <div className="font-bold text-slate-900">{o.customerName} — {o.dropoffAddress}</div>
                    <div className="text-xs text-slate-500">
                      {o.itemsDescription} ({o.weightKg} kg)
                      {o.distanceKm ? ` • ${o.distanceKm} km` : ''} • Fee: <strong className="text-slate-700">${(o.totalFee || 16).toFixed(2)}</strong> • Driver: <strong className="text-slate-700">{o.driverName || 'Waiting for driver...'}</strong>
                    </div>
                  </div>

                  <div className="text-right space-y-2">
                    <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold capitalize ${STATUS_STYLES[o.status] || 'bg-slate-100 text-slate-700'}`}>
                      {o.status?.replace('_', ' ')}
                    </span>
                    <div className="flex items-center justify-end gap-3 flex-wrap">
                      {o.podImage && (
                        <button onClick={() => setPodOrder(o)} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                          <ImageIcon className="w-3.5 h-3.5" /> View POD
                        </button>
                      )}
                      {o.barcode && (
                        <button onClick={() => setLabelOrder(o)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-blue-600 cursor-pointer">
                          <Printer className="w-3.5 h-3.5" /> Print Label
                        </button>
                      )}
                      <button onClick={() => copyTrackingLink(o.id)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
                        <Copy className="w-3.5 h-3.5" /> Copy Link
                      </button>
                      <a href={`/track/${o.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800">
                        <ExternalLink className="w-3.5 h-3.5" /> View
                      </a>
                    </div>
                  </div>
                </div>

                {o.barcode && (
                  <div className="pt-2 border-t border-slate-100 flex justify-start overflow-x-auto">
                    <Barcode value={o.barcode} format="CODE128" height={36} width={1.5} fontSize={11} margin={4} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>

      {/* Store Branding Modal (Logo + Wallpaper) */}
      {brandingOpen && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-5">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Customize Store Branding</h3>
                <p className="text-xs text-slate-500">Add your shop logo and header wallpaper</p>
              </div>
              <button onClick={() => setBrandingOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">Shop Logo (Square Image)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleBrandingUpload('logoUrl', e.target.files?.[0], 220)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold hover:file:bg-blue-100 cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">Store Header Wallpaper (Wide Photo)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleBrandingUpload('bannerUrl', e.target.files?.[0], 900)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold hover:file:bg-indigo-100 cursor-pointer"
              />
            </div>

            <button
              onClick={() => setBrandingOpen(false)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Printable Shipping Label Modal */}
      {labelOrder && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 border-2 border-slate-900 print:shadow-none print:rounded-none">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">SwiftDrop AU — Shipping Label</p>
                <h3 className="text-lg font-extrabold text-slate-900">{labelOrder.shopName}</h3>
              </div>
              <button onClick={() => setLabelOrder(null)} className="p-1.5 rounded-lg hover:bg-slate-100 print:hidden cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-1 text-sm">
              <p className="text-xs font-bold text-slate-400 uppercase">Deliver To</p>
              <p className="font-bold text-base text-slate-900">{labelOrder.customerName}</p>
              <p className="text-slate-700">{labelOrder.dropoffAddress}</p>
              <p className="text-xs text-slate-500">Phone: {labelOrder.customerPhone}</p>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl text-xs space-y-1 border">
              <p><strong>Order ID:</strong> #{labelOrder.id.slice(0, 8)}</p>
              <p><strong>Items:</strong> {labelOrder.itemsDescription} ({labelOrder.weightKg} kg)</p>
              {labelOrder.requiresId && <p className="text-red-600 font-bold">⚠ 18+ RSA PHOTO ID CHECK REQUIRED</p>}
            </div>
            <div className="flex justify-center py-2 bg-white">
              <Barcode value={labelOrder.barcode} format="CODE128" height={64} width={2} fontSize={14} />
            </div>
            <div className="flex gap-2 pt-2 print:hidden">
              <button onClick={() => window.print()} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer">
                <Printer className="w-4 h-4" /> Print Label
              </button>
              <button onClick={() => setLabelOrder(null)} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-sm cursor-pointer">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proof of Delivery Photo Modal */}
      {podOrder && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Proof of Delivery</h3>
                <p className="text-xs text-slate-500">Order #{podOrder.id.slice(0, 8)} • {podOrder.customerName}</p>
              </div>
              <button onClick={() => setPodOrder(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <img src={podOrder.podImage} alt="Proof of Delivery" className="w-full max-h-80 object-cover rounded-xl border" />
            <div className="text-xs bg-slate-50 p-3 rounded-xl space-y-1 border">
              <p><strong>Recipient / Note:</strong> {podOrder.recipientName || '—'}</p>
              <p><strong>Driver:</strong> {podOrder.driverName || '—'}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}