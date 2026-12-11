import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, doc, updateDoc, query, orderBy } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import {
  ShieldCheck, Package, UserCheck, LogOut, Truck, CheckCircle2, Clock,
  DollarSign, Store, Image as ImageIcon, X, Calendar, ArrowUpDown, Filter
} from 'lucide-react';
import { auth, db } from '../firebase';

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  assigned: 'bg-blue-100 text-blue-800 border-blue-200',
  picked_up: 'bg-purple-100 text-purple-800 border-purple-200',
  delivered: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  return_to_sender: 'bg-red-100 text-red-800 border-red-200',
};

// Lower number = higher on the table (finished items automatically go to the bottom)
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

export default function AdminDashboard({ profile }) {
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [tab, setTab] = useState('orders'); // 'orders' | 'approvals' | 'drivers'
  const [podOrder, setPodOrder] = useState(null);

  // Filter & Sort states
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'pending' | 'assigned' | 'picked_up' | 'delivered' | 'return_to_sender'
  const [dateFilter, setDateFilter] = useState('all');     // 'all' | 'today' | 'week' | 'month'
  const [sortBy, setSortBy] = useState('status_priority'); // 'status_priority' | 'date_desc' | 'date_asc'

  useEffect(() => {
    const unsubOrders = onSnapshot(query(collection(db, 'orders'), orderBy('createdAt', 'desc')), (snap) => {
      setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsubOrders();
      unsubUsers();
    };
  }, []);

  const drivers = users.filter((u) => u.role === 'driver' && u.status === 'approved');
  const onlineDrivers = drivers.filter((d) => d.isOnline);
  const pendingUsers = users.filter((u) => u.status === 'pending_approval');
  const activeOrders = orders.filter((o) => ['pending', 'assigned', 'picked_up'].includes(o.status));
  const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.totalFee) || 16), 0);

  // Filtered and sorted orders
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    return orders
      .filter((o) => {
        if (statusFilter === 'active') {
          if (!['pending', 'assigned', 'picked_up'].includes(o.status)) return false;
        } else if (statusFilter !== 'all' && o.status !== statusFilter) {
          return false;
        }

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

        // Default: Active statuses first, finished (delivered) at the bottom
        const prioA = STATUS_PRIORITY[a.status] || 99;
        const prioB = STATUS_PRIORITY[b.status] || 99;
        if (prioA !== prioB) return prioA - prioB;
        return timeB - timeA;
      });
  }, [orders, statusFilter, dateFilter, sortBy]);

  const approveUser = async (user) => {
    await updateDoc(doc(db, 'users', user.id), { status: 'approved' });
    toast.success(`Approved ${user.role}: ${user.name}`);
  };

  const assignDriver = async (orderId, driverId) => {
    const driver = drivers.find((d) => d.id === driverId);
    if (!driver) return;
    await updateDoc(doc(db, 'orders', orderId), {
      driverId: driver.id,
      driverName: driver.name,
      status: 'assigned',
    });
    toast.success(`Assigned ${driver.name} to order #${orderId.slice(0, 8)}`);
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white px-6 py-4 flex flex-wrap justify-between items-center gap-4 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">Admin Control Tower</h1>
            <p className="text-xs text-slate-400">{profile.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
              tab === 'orders' ? 'bg-blue-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Package className="w-4 h-4" /> Orders ({orders.length})
          </button>
          <button
            onClick={() => setTab('drivers')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
              tab === 'drivers' ? 'bg-blue-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Truck className="w-4 h-4" /> Drivers ({onlineDrivers.length}/{drivers.length})
          </button>
          <button
            onClick={() => setTab('approvals')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
              tab === 'approvals' ? 'bg-blue-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <UserCheck className="w-4 h-4" /> Approvals
            {pendingUsers.length > 0 && (
              <span className="px-1.5 py-0.5 text-xs bg-amber-500 text-slate-950 font-bold rounded-full">
                {pendingUsers.length}
              </span>
            )}
          </button>
          <button
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-xl text-sm font-medium transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {/* Clickable KPI Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <button
            onClick={() => {
              setTab('orders');
              setStatusFilter('active');
            }}
            className="text-left bg-white p-4 rounded-2xl shadow-sm border border-slate-200 hover:border-blue-400 hover:shadow transition flex items-center gap-3.5 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Active Orders</p>
              <p className="text-xl font-extrabold text-slate-900">{activeOrders.length}</p>
            </div>
          </button>

          <button
            onClick={() => setTab('drivers')}
            className="text-left bg-white p-4 rounded-2xl shadow-sm border border-slate-200 hover:border-emerald-400 hover:shadow transition flex items-center gap-3.5 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Drivers Online</p>
              <p className="text-xl font-extrabold text-slate-900">
                {onlineDrivers.length} <span className="text-xs font-normal text-slate-400">/ {drivers.length}</span>
              </p>
            </div>
          </button>

          <button
            onClick={() => setTab('approvals')}
            className="text-left bg-white p-4 rounded-2xl shadow-sm border border-slate-200 hover:border-amber-400 hover:shadow transition flex items-center gap-3.5 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Pending Approvals</p>
              <p className="text-xl font-extrabold text-slate-900">{pendingUsers.length}</p>
            </div>
          </button>

          <button
            onClick={() => {
              setTab('orders');
              setStatusFilter('all');
            }}
            className="text-left bg-white p-4 rounded-2xl shadow-sm border border-slate-200 hover:border-indigo-400 hover:shadow transition flex items-center gap-3.5 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Gross Volume</p>
              <p className="text-xl font-extrabold text-slate-900">${totalRevenue.toFixed(2)}</p>
            </div>
          </button>
        </div>

        {/* ORDERS TAB */}
        {tab === 'orders' && (
          <div className="space-y-4">
            {/* Filter & Sort Toolbar */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 flex items-center gap-1 mr-1">
                  <Filter className="w-3.5 h-3.5" /> Status:
                </span>
                {[
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active Only' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'assigned', label: 'Assigned' },
                  { id: 'picked_up', label: 'Picked Up' },
                  { id: 'delivered', label: 'Delivered' },
                  { id: 'return_to_sender', label: 'RTS' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStatusFilter(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      statusFilter === s.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white"
                  >
                    <option value="all">All Dates</option>
                    <option value="today">Today</option>
                    <option value="week">Last 7 Days</option>
                    <option value="month">Last 30 Days</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white"
                  >
                    <option value="status_priority">Active First (Delivered Bottom)</option>
                    <option value="date_desc">Date: Newest First</option>
                    <option value="date_asc">Date: Oldest First</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scrollable Table with Sticky Header */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="max-h-[62vh] overflow-y-auto overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-xs border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="p-4">Order / Date</th>
                      <th className="p-4">Shop</th>
                      <th className="p-4">Customer & Drop-off</th>
                      <th className="p-4">Items / Payout</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Driver / POD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.length === 0 && (
                      <tr>
                        <td colSpan="6" className="p-10 text-center text-slate-400">
                          No orders match your selected filters.
                        </td>
                      </tr>
                    )}
                    {filteredOrders.map((o) => {
                      const createdDate = getOrderDate(o);
                      const isFinished = o.status === 'delivered';
                      return (
                        <tr
                          key={o.id}
                          className={`hover:bg-slate-50/70 transition ${isFinished ? 'opacity-75 bg-slate-50/40' : ''}`}
                        >
                          <td className="p-4 font-mono text-xs">
                            <div className="font-semibold text-slate-800">#{o.id.slice(0, 8)}</div>
                            <div className="text-slate-400">{o.barcode || '—'}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {createdDate.getTime() > 0 ? createdDate.toLocaleDateString() : '—'}
                            </div>
                          </td>
                          <td className="p-4 font-semibold text-slate-800">{o.shopName}</td>
                          <td className="p-4">
                            <div className="font-medium text-slate-900">{o.customerName}</div>
                            <div className="text-xs text-slate-500">{o.dropoffAddress}</div>
                          </td>
                          <td className="p-4 text-xs">
                            <div className="text-slate-700">{o.itemsDescription} ({o.weightKg} kg)</div>
                            <div className="text-emerald-700 font-semibold mt-0.5">
                              Driver Pay: ${(o.driverPayout || 12.8).toFixed(2)} AUD
                            </div>
                          </td>
                          <td className="p-4">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border capitalize ${
                                STATUS_STYLES[o.status] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {o.status?.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="p-4">
                            {o.status === 'pending' ? (
                              <select
                                defaultValue=""
                                onChange={(e) => assignDriver(o.id, e.target.value)}
                                className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="" disabled>Select Driver...</option>
                                {drivers.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.isOnline ? '🟢 ' : '⚪ '}
                                    {d.name} ({d.isOnline ? 'Online' : 'Offline'})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div className="space-y-1">
                                <div className="text-xs font-medium text-slate-700">{o.driverName || '—'}</div>
                                {o.podImage && (
                                  <button
                                    onClick={() => setPodOrder(o)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" /> View POD Photo
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* DRIVERS TAB */}
        {tab === 'drivers' && (
          <div className="grid md:grid-cols-2 gap-4">
            {drivers.length === 0 && (
              <div className="md:col-span-2 bg-white p-10 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
                No approved drivers yet.
              </div>
            )}
            {drivers
              .slice()
              .sort((a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline)))
              .map((d) => (
                <div
                  key={d.id}
                  className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      d.isOnline ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'
                    }`}>
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900">{d.name}</h3>
                      <p className="text-xs text-slate-500">{d.email} • {d.vehicle || 'Vehicle N/A'}</p>
                    </div>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                    d.isOnline ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {d.isOnline ? '🟢 Online' : '⚪ Offline'}
                  </span>
                </div>
              ))}
          </div>
        )}

        {/* APPROVALS TAB */}
        {tab === 'approvals' && (
          <div className="space-y-3">
            {pendingUsers.length === 0 && (
              <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
                All caught up! No pending shop or driver applications.
              </div>
            )}
            {pendingUsers.map((u) => (
              <div
                key={u.id}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 flex flex-wrap justify-between items-center gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                    u.role === 'shop' ? 'bg-indigo-50 text-indigo-600' : 'bg-blue-50 text-blue-600'
                  }`}>
                    {u.role === 'shop' ? <Store className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
                  </div>
                  <div>
                    <span className="text-[11px] uppercase font-bold tracking-wide text-blue-600">{u.role}</span>
                    <h3 className="font-bold text-slate-900">{u.name}</h3>
                    <p className="text-xs text-slate-500">
                      {u.email} • ABN: {u.abn} {u.address && `• ${u.address}`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => approveUser(u)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Approve Account
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Proof of Delivery Photo Modal */}
      {podOrder && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Proof of Delivery</h3>
                <p className="text-xs text-slate-500">Order #{podOrder.id.slice(0, 8)} • {podOrder.shopName}</p>
              </div>
              <button onClick={() => setPodOrder(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <img src={podOrder.podImage} alt="Proof of Delivery" className="w-full max-h-80 object-cover rounded-xl border" />
            <div className="text-xs bg-slate-50 p-3 rounded-xl space-y-1 border">
              <p><strong>Recipient / Note:</strong> {podOrder.recipientName || '—'}</p>
              <p><strong>Driver:</strong> {podOrder.driverName || '—'}</p>
              {podOrder.rsaDobVerified && (
                <p className="text-emerald-700 font-semibold">18+ RSA DOB Verified: {podOrder.rsaDobVerified}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}