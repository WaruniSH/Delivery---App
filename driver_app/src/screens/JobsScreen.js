import React, { useEffect, useState, useMemo } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, Switch, ScrollView
} from 'react-native';
import { collection, query, where, onSnapshot, doc, runTransaction, updateDoc } from 'firebase/firestore';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import { MapPin, Package, ShieldAlert, CheckCircle, List, Map as MapIcon, X } from 'lucide-react-native';
import { db } from '../../firebase';

const MELBOURNE_REGION = {
  latitude: -37.8768,
  longitude: 145.1648,
  latitudeDelta: 0.18,
  longitudeDelta: 0.18,
};

export default function JobsScreen({ profile, showToast, onJobClaimed }) {
  const [jobs, setJobs] = useState([]);
  const [isOnline, setIsOnline] = useState(Boolean(profile.isOnline));
  const [displayMode, setDisplayMode] = useState('list'); // 'list' | 'map'
  const [region, setRegion] = useState(MELBOURNE_REGION);
  const [coordCache, setCoordCache] = useState({});
  const [selectedPinGroup, setSelectedPinGroup] = useState(null);

  useEffect(() => {
    const q = query(collection(db, 'orders'), where('status', '==', 'pending'));
    return onSnapshot(q, (snap) => {
      setJobs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  // Center map on driver's live GPS when Map View is opened
  useEffect(() => {
    if (displayMode !== 'map') return;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setRegion({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        latitudeDelta: 0.12,
        longitudeDelta: 0.12,
      });
    })();
  }, [displayMode]);

  // Geocode any job pickup addresses that don't already have saved pickupCoords
  useEffect(() => {
    if (displayMode !== 'map' || jobs.length === 0) return;
    let active = true;
    (async () => {
      for (const job of jobs) {
        if (job.pickupCoords?.lat && job.pickupCoords?.lon) continue;
        const addr = job.pickupAddress;
        if (!addr || coordCache[addr]) continue;
        try {
          const results = await Location.geocodeAsync(addr);
          if (active && results?.[0]) {
            setCoordCache((prev) => ({
              ...prev,
              [addr]: { lat: results[0].latitude, lon: results[0].longitude },
            }));
          }
        } catch {
          // Skip unresolvable address
        }
      }
    })();
    return () => { active = false; };
  }, [displayMode, jobs]);

  // Group jobs by store location for clean red balloon map pins
  const mapGroups = useMemo(() => {
    const groups = {};
    jobs.forEach((job) => {
      const coords =
        job.pickupCoords?.lat && job.pickupCoords?.lon
          ? job.pickupCoords
          : coordCache[job.pickupAddress];
      if (!coords) return;

      const key = `${job.shopName}__${job.pickupAddress}`;
      if (!groups[key]) {
        groups[key] = {
          key,
          shopName: job.shopName,
          pickupAddress: job.pickupAddress,
          lat: coords.lat,
          lon: coords.lon,
          orders: [],
        };
      }
      groups[key].orders.push(job);
    });
    return Object.values(groups);
  }, [jobs, coordCache]);

  const toggleOnline = async (val) => {
    setIsOnline(val);
    await updateDoc(doc(db, 'users', profile.id), { isOnline: val });
    showToast(val ? 'You are now Online and ready for jobs!' : 'You are now Offline.', val ? 'success' : 'error');
  };

  const acceptJob = async (job) => {
    if (!isOnline) {
      return showToast('Switch Online first to accept delivery jobs.', 'error');
    }
    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'orders', job.id);
        const snap = await tx.get(orderRef);
        if (!snap.exists() || snap.data().status !== 'pending') {
          throw new Error('This job was already claimed by another driver.');
        }
        tx.update(orderRef, {
          status: 'assigned',
          driverId: profile.id,
          driverName: profile.name,
        });
      });
      setSelectedPinGroup(null);
      showToast(`Job accepted! Head to ${job.shopName}.`, 'success');
      onJobClaimed();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <View style={styles.container}>
      {/* Online / Offline Banner */}
      <View style={[styles.statusBar, isOnline ? styles.statusOnline : styles.statusOffline]}>
        <View>
          <Text style={styles.statusTitle}>{isOnline ? 'Online — Ready for Jobs' : 'Currently Offline'}</Text>
          <Text style={styles.statusSub}>{profile.name} • {profile.vehicle || 'Standard Vehicle'}</Text>
        </View>
        <Switch
          value={isOnline}
          onValueChange={toggleOnline}
          trackColor={{ false: '#64748b', true: '#34d399' }}
          thumbColor="#ffffff"
        />
      </View>

      {/* List View vs Map View Switcher */}
      <View style={styles.viewToggleBar}>
        <TouchableOpacity
          style={[styles.toggleBtn, displayMode === 'list' && styles.toggleBtnActive]}
          onPress={() => setDisplayMode('list')}
        >
          <List color={displayMode === 'list' ? '#fff' : '#475569'} size={16} />
          <Text style={[styles.toggleText, displayMode === 'list' && styles.toggleTextActive]}>
            List ({jobs.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleBtn, displayMode === 'map' && styles.toggleBtnActive]}
          onPress={() => setDisplayMode('map')}
        >
          <MapIcon color={displayMode === 'map' ? '#fff' : '#475569'} size={16} />
          <Text style={[styles.toggleText, displayMode === 'map' && styles.toggleTextActive]}>
            Map View
          </Text>
        </TouchableOpacity>
      </View>

      {displayMode === 'list' ? (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Package color="#94a3b8" size={40} />
              <Text style={styles.emptyText}>No open deliveries right now.</Text>
              <Text style={styles.emptySub}>New jobs from partner shops will appear here live.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.shopName}>{item.shopName}</Text>
                <View style={styles.payoutPill}>
                  <Text style={styles.payout}>${(item.driverPayout || 12.8).toFixed(2)} AUD</Text>
                </View>
              </View>

              <View style={styles.infoRow}>
                <MapPin color="#2563eb" size={15} />
                <Text style={styles.meta}>Pickup: {item.pickupAddress}</Text>
              </View>
              <View style={styles.infoRow}>
                <MapPin color="#059669" size={15} />
                <Text style={styles.meta}>Drop-off: {item.dropoffAddress}</Text>
              </View>
              <View style={styles.infoRow}>
                <Package color="#64748b" size={15} />
                <Text style={styles.items}>
                  {item.itemsDescription} ({item.weightKg || 1} kg)
                  {item.distanceKm ? ` • ${item.distanceKm} km` : ''}
                </Text>
              </View>

              {item.requiresId && (
                <View style={styles.rsaBadge}>
                  <ShieldAlert color="#dc2626" size={13} />
                  <Text style={styles.rsaText}>18+ RSA ID CHECK REQUIRED</Text>
                </View>
              )}

              <TouchableOpacity style={styles.acceptBtn} onPress={() => acceptJob(item)}>
                <CheckCircle color="#ffffff" size={17} />
                <Text style={styles.acceptBtnText}>Accept Delivery</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      ) : (
        <View style={{ flex: 1 }}>
          <MapView
            style={{ flex: 1 }}
            region={region}
            onRegionChangeComplete={setRegion}
            showsUserLocation={true}
            showsMyLocationButton={true}
          >
            {mapGroups.map((group) => (
              <Marker
                key={group.key}
                coordinate={{ latitude: group.lat, longitude: group.lon }}
                onPress={() => setSelectedPinGroup(group)}
              >
                <View style={styles.balloonWrap}>
                  <View style={styles.balloonPin}>
                    <Text style={styles.balloonCount}>{group.orders.length}</Text>
                  </View>
                  <View style={styles.balloonTip} />
                </View>
              </Marker>
            ))}
          </MapView>

          {/* Bottom Sheet Card when a Red Pin is Tapped */}
          {selectedPinGroup && (
            <View style={styles.mapSheet}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.shopName}>{selectedPinGroup.shopName}</Text>
                  <Text style={styles.items}>{selectedPinGroup.pickupAddress}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedPinGroup(null)} style={styles.closeSheetBtn}>
                  <X color="#475569" size={18} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 210, marginTop: 10 }}>
                {selectedPinGroup.orders.map((order) => (
                  <View key={order.id} style={styles.sheetOrderRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.sheetCustomer}>{order.customerName} — {order.dropoffAddress}</Text>
                      <Text style={styles.items}>
                        {order.itemsDescription} • ${(order.driverPayout || 12.8).toFixed(2)} AUD
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.sheetAcceptBtn} onPress={() => acceptJob(order)}>
                      <Text style={styles.sheetAcceptText}>Accept</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f5f9' },
  statusBar: { padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusOnline: { backgroundColor: '#059669' },
  statusOffline: { backgroundColor: '#334155' },
  statusTitle: { fontSize: 15, fontWeight: '800', color: '#ffffff' },
  statusSub: { fontSize: 12, color: '#e2e8f0', marginTop: 2 },
  viewToggleBar: { flexDirection: 'row', backgroundColor: '#ffffff', padding: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  toggleBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 9, borderRadius: 10, backgroundColor: '#f1f5f9' },
  toggleBtnActive: { backgroundColor: '#0f172a' },
  toggleText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  toggleTextActive: { color: '#ffffff' },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 16, marginBottom: 14, elevation: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  shopName: { fontSize: 16, fontWeight: '800', color: '#0f172a', flex: 1 },
  payoutPill: { backgroundColor: '#ecfdf5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  payout: { fontSize: 13, fontWeight: '800', color: '#059669' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 5 },
  meta: { fontSize: 13, color: '#334155', flex: 1 },
  items: { fontSize: 12, color: '#64748b', flex: 1 },
  rsaBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, alignSelf: 'flex-start', backgroundColor: '#fef2f2', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  rsaText: { color: '#dc2626', fontSize: 11, fontWeight: '700' },
  acceptBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#2563eb', padding: 13, borderRadius: 12, marginTop: 14 },
  acceptBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  emptyBox: { alignItems: 'center', marginTop: 70 },
  emptyText: { fontSize: 16, fontWeight: '700', color: '#475569', marginTop: 12 },
  emptySub: { fontSize: 13, color: '#94a3b8', marginTop: 4 },
  balloonWrap: { alignItems: 'center' },
  balloonPin: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#dc2626', borderWidth: 2.5, borderColor: '#ffffff', justifyContent: 'center', alignItems: 'center', elevation: 4 },
  balloonCount: { color: '#ffffff', fontWeight: '900', fontSize: 14 },
  balloonTip: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#dc2626', marginTop: -2 },
  mapSheet: { position: 'absolute', bottom: 14, left: 14, right: 14, backgroundColor: '#ffffff', borderRadius: 18, padding: 16, elevation: 6 },
  closeSheetBtn: { padding: 6, backgroundColor: '#f1f5f9', borderRadius: 8 },
  sheetOrderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  sheetCustomer: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  sheetAcceptBtn: { backgroundColor: '#2563eb', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9 },
  sheetAcceptText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
});