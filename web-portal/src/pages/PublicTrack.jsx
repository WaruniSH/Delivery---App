import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { Check, Package, MapPin, Truck, AlertTriangle, Camera } from 'lucide-react';
import { db } from '../firebase';

const STAGES = [
  { key: 'pending', label: 'Booked' },
  { key: 'assigned', label: 'Driver Assigned' },
  { key: 'picked_up', label: 'On the Way' },
  { key: 'delivered', label: 'Delivered' },
];

export default function PublicTrack() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);

  useEffect(() => {
    return onSnapshot(doc(db, 'orders', orderId), (snap) => {
      setOrder(snap.exists() ? { id: snap.id, ...snap.data() } : false);
    });
  }, [orderId]);

  if (order === null) return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading tracking info...</div>;
  if (order === false) return <div className="min-h-screen flex items-center justify-center text-red-600 font-semibold">Order not found.</div>;

  const currentIdx = STAGES.findIndex((s) => s.key === order.status);

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 p-7 space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <span className="text-xs font-mono text-slate-400">ORDER #{order.id.slice(0, 8)}</span>
            <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">Delivery from {order.shopName}</h1>
            <p className="text-sm text-slate-600 flex items-center gap-1.5 mt-1">
              <MapPin className="w-4 h-4 text-blue-600 shrink-0" /> {order.dropoffAddress}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {STAGES.map((stage, i) => {
            const done = i <= currentIdx;
            return (
              <div key={stage.key} className="text-center space-y-2">
                <div className={`w-8 h-8 mx-auto rounded-full flex items-center justify-center text-xs font-bold ${
                  done ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-400'
                }`}>
                  {done ? <Check className="w-4 h-4" /> : i + 1}
                </div>
                <p className={`text-[11px] font-semibold ${done ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {stage.label}
                </p>
              </div>
            );
          })}
        </div>

        <div className="text-sm bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-2">
          <p><strong>Items:</strong> {order.itemsDescription}</p>
          <p className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-blue-600" />
            <strong>Driver:</strong> {order.driverName || 'Assigning nearby driver...'}
          </p>
          {order.driverLocation && (
            <p className="text-xs text-emerald-700 font-mono bg-emerald-50 px-2.5 py-1.5 rounded-lg">
              Live Driver GPS: {order.driverLocation.lat.toFixed(4)}, {order.driverLocation.lng.toFixed(4)}
            </p>
          )}
          {order.status === 'return_to_sender' && (
            <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Returning to {order.shopName}: {order.rtsReason}
            </p>
          )}
        </div>

        {order.status === 'delivered' && order.podImage && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <Camera className="w-4 h-4" /> Proof of Delivery
            </p>
            <img src={order.podImage} alt="Proof of Delivery" className="w-full max-h-72 object-cover rounded-xl border border-slate-200" />
            {order.recipientName && (
              <p className="text-xs text-slate-600">
                <strong>Received by / Note:</strong> {order.recipientName}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}