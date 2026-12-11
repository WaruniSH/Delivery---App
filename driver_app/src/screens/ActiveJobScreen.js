import React, { useEffect, useState, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Linking,
  TextInput, ScrollView, Modal, Image, ActivityIndicator
} from 'react-native';
import { collection, query, where, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {
  Navigation, Phone, ScanBarcode, CheckCircle2, AlertTriangle,
  Package, Camera, RotateCcw, KeyRound, ArrowUp, ArrowDown,
  Compass, Map, Store, MapPin, Check
} from 'lucide-react-native';
import { db } from '../../firebase';

// Calculate distance in km between two GPS points (Haversine formula)
function getDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function ActiveJobScreen({ profile, showToast }) {
  const [activeOrders, setActiveOrders] = useState([]);
  const [viewMode, setViewMode] = useState('pickups'); // 'pickups' | 'dropoffs'

  // Grouped Pickup states (keyed by storeKey)
  const [pickupStage, setPickupStage] = useState({}); // { [storeKey]: 'idle' | 'on_the_way' | 'arrived' }
  const [scannedMap, setScannedMap] = useState({});   // { [orderId]: scannedCode }
  const [scanningOrder, setScanningOrder] = useState(null);
  const [manualOrderId, setManualOrderId] = useState(null);
  const [manualCode, setManualCode] = useState('');

  // Drop-off Route states
  const [routeOrder, setRouteOrder] = useState([]);
  const [selectedDropoffId, setSelectedDropoffId] = useState(null);
  const [showRoutePlanner, setShowRoutePlanner] = useState(false);
  const [optimizing, setOptimizing] = useState(false);

  // Proof of Delivery & RTS states
  const [recipientName, setRecipientName] = useState('');
  const [dobCheck, setDobCheck] = useState('');
  const [podImage, setPodImage] = useState(null);
  const [rtsReason, setRtsReason] = useState('');

  const [permission, requestPermission] = useCameraPermissions();

  // Load ALL assigned or picked-up orders for this driver
  useEffect(() => {
    const q = query(
      collection(db, 'orders'),
      where('driverId', '==', profile.id),
      where('status', 'in', ['assigned', 'picked_up'])
    );
    return onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setActiveOrders(list);

      const dropoffs = list.filter((o) => o.status === 'picked_up');
      const pickups = list.filter((o) => o.status === 'assigned');

      // Maintain custom drop-off route order
      setRouteOrder((prev) => {
        const dropIds = dropoffs.map((o) => o.id);
        const kept = prev.filter((id) => dropIds.includes(id));
        const added = dropIds.filter((id) => !kept.includes(id));
        return [...kept, ...added];
      });

      setSelectedDropoffId((prev) => {
        if (prev && dropoffs.some((o) => o.id === prev)) return prev;
        return dropoffs[0]?.id || null;
      });

      // Auto-switch tab if one section is empty
      setViewMode((prev) => {
        if (prev === 'pickups' && pickups.length === 0 && dropoffs.length > 0) return 'dropoffs';
        if (prev === 'dropoffs' && dropoffs.length === 0 && pickups.length > 0) return 'pickups';
        return prev;
      });
    });
  }, [profile.id]);

  // Group all 'assigned' orders by Store Name + Pickup Address
  const pickupGroups = useMemo(() => {
    const groups = {};
    activeOrders
      .filter((o) => o.status === 'assigned')
      .forEach((order) => {
        const key = `${order.shopName || 'Store'}__${order.pickupAddress || ''}`;
        if (!groups[key]) {
          groups[key] = {
            key,
            shopName: order.shopName || 'Partner Store',
            pickupAddress: order.pickupAddress || 'Store Pickup',
            orders: [],
          };
        }
        groups[key].orders.push(order);
      });
    return Object.values(groups);
  }, [activeOrders]);

  // Drop-off orders sorted by driver's chosen route sequence
  const orderedDropoffs = useMemo(() => {
    return routeOrder
      .map((id) => activeOrders.find((o) => o.id === id && o.status === 'picked_up'))
      .filter(Boolean);
  }, [routeOrder, activeOrders]);

  const activeDropoff =
    orderedDropoffs.find((o) => o.id === selectedDropoffId) || orderedDropoffs[0] || null;

  // Share live GPS for ALL orders currently in 'picked_up' status
  const pickedUpIds = orderedDropoffs.map((o) => o.id).join(',');
  useEffect(() => {
    let sub = null;
    const startGps = async () => {
      if (!pickedUpIds) return;
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const ids = pickedUpIds.split(',');
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 25 },
        async (loc) => {
          const coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
          await Promise.all(
            ids.map((id) => updateDoc(doc(db, 'orders', id), { driverLocation: coords }))
          );
        }
      );
    };
    startGps();
    return () => {
      if (sub) sub.remove();
    };
  }, [pickedUpIds]);

  const openMaps = (address) => {
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`);
  };

  // --- PICKUP WORKFLOW ---
  const setStoreStage = (storeKey, stage, shopName) => {
    setPickupStage((prev) => ({ ...prev, [storeKey]: stage }));
    if (stage === 'on_the_way') {
      showToast(`On your way to ${shopName}.`, 'success');
    } else if (stage === 'arrived') {
      showToast(`Arrived at ${shopName}. Scan each parcel below.`, 'success');
    }
  };

  const startScanForOrder = async (order) => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return showToast('Camera permission is required to scan barcodes.', 'error');
    }
    setScanningOrder(order);
  };

  const handleBarcodeScanned = ({ data }) => {
    const order = scanningOrder;
    setScanningOrder(null);
    if (!order) return;

    if (order.barcode && data.trim() !== order.barcode.trim()) {
      setManualOrderId(order.id);
      return showToast(`Wrong barcode for ${order.customerName}! Try again or enter last 5 chars.`, 'error');
    }
    setScannedMap((prev) => ({ ...prev, [order.id]: data.trim() }));
    setManualOrderId(null);
    setManualCode('');
    showToast(`Scanned ${order.customerName}'s parcel!`, 'success');
  };

  const handleManualVerify = (order) => {
    const entered = manualCode.trim().toUpperCase();
    if (entered.length !== 5) {
      return showToast('Enter the exact last 5 characters of the barcode.', 'error');
    }
    if (order.barcode) {
      const expectedLast5 = order.barcode.trim().slice(-5).toUpperCase();
      if (entered !== expectedLast5) {
        return showToast('Incorrect code! Check the last 5 characters on the box.', 'error');
      }
    }
    setScannedMap((prev) => ({ ...prev, [order.id]: `MANUAL_${entered}` }));
    setManualOrderId(null);
    setManualCode('');
    showToast(`Verified ${order.customerName}'s parcel!`, 'success');
  };

  const confirmGroupPickup = async (group) => {
    const unscanned = group.orders.filter((o) => !scannedMap[o.id]);
    if (unscanned.length > 0) {
      return showToast(`Please scan all ${group.orders.length} parcels first (${unscanned.length} left).`, 'error');
    }
    try {
      await Promise.all(
        group.orders.map((o) =>
          updateDoc(doc(db, 'orders', o.id), {
            status: 'picked_up',
            scannedBarcode: scannedMap[o.id],
            pickedUpAt: serverTimestamp(),
          })
        )
      );
      showToast(`Picked up all ${group.orders.length} orders from ${group.shopName}!`, 'success');
      if (pickupGroups.length === 1) {
        setViewMode('dropoffs');
      }
    } catch (err) {
      showToast('Pickup update failed: ' + err.message, 'error');
    }
  };

  const displayMaskedBarcode = (barcode) => {
    if (!barcode) return 'N/A';
    return barcode.length > 5 ? `${barcode.slice(0, -5)}*****` : barcode;
  };

  // --- DROP-OFF WORKFLOW ---
  const selectDropoff = (orderId) => {
    setSelectedDropoffId(orderId);
    setRecipientName('');
    setDobCheck('');
    setPodImage(null);
    setRtsReason('');
  };

  const moveStop = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= routeOrder.length) return;
    const updated = [...routeOrder];
    const temp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = temp;
    setRouteOrder(updated);
    showToast(`Moved drop-off to Stop #${targetIdx + 1}`, 'success');
  };

  const autoSortByGps = async () => {
    if (orderedDropoffs.length < 2) {
      return showToast('You need at least 2 drop-offs to optimize the route.', 'error');
    }
    setOptimizing(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setOptimizing(false);
        return showToast('Location permission is required to optimize by GPS.', 'error');
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      let currentLat = loc.coords.latitude;
      let currentLng = loc.coords.longitude;

      const geocoded = await Promise.all(
        orderedDropoffs.map(async (job) => {
          try {
            const results = await Location.geocodeAsync(job.dropoffAddress);
            if (results && results.length > 0) {
              return { id: job.id, lat: results[0].latitude, lng: results[0].longitude };
            }
          } catch {
            // Fallback if address fails geocoding
          }
          return { id: job.id, lat: null, lng: null };
        })
      );

      const remaining = [...geocoded];
      const sortedIds = [];
      while (remaining.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const item = remaining[i];
          if (item.lat !== null && item.lng !== null) {
            const d = getDistanceKm(currentLat, currentLng, item.lat, item.lng);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
        }
        const [chosen] = remaining.splice(bestIdx, 1);
        sortedIds.push(chosen.id);
        if (chosen.lat !== null && chosen.lng !== null) {
          currentLat = chosen.lat;
          currentLng = chosen.lng;
        }
      }

      setRouteOrder(sortedIds);
      setSelectedDropoffId(sortedIds[0]);
      showToast('Drop-off route optimized by your GPS!', 'success');
    } catch (err) {
      showToast('Could not optimize route: ' + err.message, 'error');
    } finally {
      setOptimizing(false);
    }
  };

  const openMultiStopMaps = () => {
    if (orderedDropoffs.length === 0) return;
    const addresses = orderedDropoffs.map((job) => job.dropoffAddress);
    const destination = encodeURIComponent(addresses[addresses.length - 1]);
    const waypoints =
      addresses.length > 1
        ? `&waypoints=${encodeURIComponent(addresses.slice(0, -1).join('|'))}`
        : '';
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${destination}${waypoints}&travelmode=driving`
    );
  };

  const takePodPhoto = async () => {
    try {
      let perm = await ImagePicker.getCameraPermissionsAsync();
      if (!perm.granted) {
        perm = await ImagePicker.requestCameraPermissionsAsync();
      }
      if (!perm.granted) {
        return showToast('Camera permission denied. Enable it in Phone Settings > Apps > Expo Go.', 'error');
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.2,
        base64: true,
      });
      if (!result.canceled && result.assets?.[0]?.base64) {
        setPodImage(`data:image/jpeg;base64,${result.assets[0].base64}`);
        showToast('POD photo captured!', 'success');
      }
    } catch (err) {
      showToast(`Camera error: ${err.message}`, 'error');
    }
  };

  const completeDelivery = async () => {
    if (!podImage) return showToast('Please take a Proof of Delivery photo first.', 'error');
    if (!recipientName.trim()) return showToast('Enter the recipient name or drop-off note.', 'error');
    if (activeDropoff.requiresId && !dobCheck.trim()) {
      return showToast('RSA 18+ Check: Enter customer DOB (DD/MM/YYYY).', 'error');
    }
    await updateDoc(doc(db, 'orders', activeDropoff.id), {
      status: 'delivered',
      recipientName: recipientName.trim(),
      podImage,
      rsaDobVerified: activeDropoff.requiresId ? dobCheck.trim() : null,
      deliveredAt: serverTimestamp(),
    });
    setRecipientName('');
    setDobCheck('');
    setPodImage(null);
    showToast(`Delivered! Earned $${(activeDropoff.driverPayout || 12.8).toFixed(2)} AUD.`, 'success');
  };

  const triggerReturnToSender = async () => {
    if (!rtsReason.trim()) return showToast('Enter a reason for Return to Sender.', 'error');
    await updateDoc(doc(db, 'orders', activeDropoff.id), {
      status: 'return_to_sender',
      rtsReason: rtsReason.trim(),
      rtsFee: 12.0,
    });
    setRtsReason('');
    setPodImage(null);
    showToast('Return to Sender logged (+$12.00 RTS fee).', 'error');
  };

  if (activeOrders.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Package color="#94a3b8" size={42} />
        <Text style={styles.emptyTitle}>No Active Deliveries</Text>
        <Text style={styles.emptySub}>Accept one or more jobs from the Available Jobs tab.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Top Mode Switcher: Pickups vs Drop-offs */}
      <View style={styles.modeBar}>
        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'pickups' && styles.modeBtnActive]}
          onPress={() => setViewMode('pickups')}
        >
          <Store color={viewMode === 'pickups' ? '#fff' : '#475569'} size={16} />
          <Text style={[styles.modeText, viewMode === 'pickups' && styles.modeTextActive]}>
            Pickups ({pickupGroups.length} {pickupGroups.length === 1 ? 'Store' : 'Stores'})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'dropoffs' && styles.modeBtnActive]}
          onPress={() => setViewMode('dropoffs')}
        >
          <MapPin color={viewMode === 'dropoffs' ? '#fff' : '#475569'} size={16} />
          <Text style={[styles.modeText, viewMode === 'dropoffs' && styles.modeTextActive]}>
            Drop-offs ({orderedDropoffs.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* ==================== PICKUPS VIEW (GROUPED BY STORE) ==================== */}
      {viewMode === 'pickups' ? (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {pickupGroups.length === 0 ? (
            <View style={styles.emptyCard}>
              <CheckCircle2 color="#059669" size={36} />
              <Text style={styles.emptyTitle}>All Parcels Picked Up!</Text>
              <Text style={styles.emptySub}>Switch to the Drop-offs tab to start delivering.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setViewMode('dropoffs')}>
                <Text style={styles.primaryBtnText}>Go to Drop-offs ({orderedDropoffs.length})</Text>
              </TouchableOpacity>
            </View>
          ) : (
            pickupGroups.map((group) => {
              const stage = pickupStage[group.key] || 'idle';
              const scannedCount = group.orders.filter((o) => Boolean(scannedMap[o.id])).length;
              const allScanned = scannedCount === group.orders.length;

              return (
                <View key={group.key} style={styles.card}>
                  <View style={styles.storeHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickupBadge}>
                        PICKUP • {group.orders.length} {group.orders.length === 1 ? 'ORDER' : 'ORDERS'}
                      </Text>
                      <Text style={styles.title}>{group.shopName}</Text>
                      <Text style={styles.detail}>{group.pickupAddress}</Text>
                    </View>
                  </View>

                  {/* Stage 1: Idle -> On My Way */}
                  {stage === 'idle' && (
                    <View style={styles.stageBox}>
                      <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={() => setStoreStage(group.key, 'on_the_way', group.shopName)}
                      >
                        <Navigation color="#fff" size={17} />
                        <Text style={styles.primaryBtnText}>On My Way to Pickup</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Stage 2: On My Way -> Navigate + Arrived (No 100m GPS lock) */}
                  {stage === 'on_the_way' && (
                    <View style={styles.stageBox}>
                      <TouchableOpacity style={styles.navBtn} onPress={() => openMaps(group.pickupAddress)}>
                        <Navigation color="#fff" size={16} />
                        <Text style={styles.navBtnText}>Navigate to {group.shopName}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.completeBtn, { marginTop: 10 }]}
                        onPress={() => setStoreStage(group.key, 'arrived', group.shopName)}
                      >
                        <MapPin color="#fff" size={17} />
                        <Text style={styles.primaryBtnText}>I Have Arrived at Store</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Stage 3: Arrived -> Vertical Checklist of Customer Names + Scan */}
                  {stage === 'arrived' && (
                    <View style={styles.stageBox}>
                      <Text style={styles.label}>
                        SCAN ALL ORDERS ({scannedCount}/{group.orders.length} SCANNED)
                      </Text>

                      {group.orders.map((order, idx) => {
                        const isScanned = Boolean(scannedMap[order.id]);
                        const isManualOpen = manualOrderId === order.id;

                        return (
                          <View
                            key={order.id}
                            style={[styles.orderRow, isScanned && styles.orderRowScanned]}
                          >
                            <View style={styles.orderRowTop}>
                              <View style={[styles.tickCircle, isScanned && styles.tickCircleDone]}>
                                {isScanned ? (
                                  <Check color="#fff" size={14} />
                                ) : (
                                  <Text style={styles.tickNum}>{idx + 1}</Text>
                                )}
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.orderCustomer}>{order.customerName}</Text>
                                <Text style={styles.orderSub}>
                                  {order.itemsDescription} ({order.weightKg} kg) • {displayMaskedBarcode(order.barcode)}
                                </Text>
                              </View>
                              {isScanned && <Text style={styles.scannedTag}>SCANNED</Text>}
                            </View>

                            {!isScanned && (
                              <View style={styles.scanRowActions}>
                                <TouchableOpacity
                                  style={styles.scanSmallBtn}
                                  onPress={() => startScanForOrder(order)}
                                >
                                  <ScanBarcode color="#fff" size={15} />
                                  <Text style={styles.scanSmallText}>Scan Barcode</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={styles.manualSmallBtn}
                                  onPress={() => {
                                    setManualOrderId(isManualOpen ? null : order.id);
                                    setManualCode('');
                                  }}
                                >
                                  <KeyRound color="#0f172a" size={14} />
                                  <Text style={styles.manualSmallText}>Last 5 Chars</Text>
                                </TouchableOpacity>
                              </View>
                            )}

                            {!isScanned && isManualOpen && (
                              <View style={styles.manualInline}>
                                <TextInput
                                  style={[styles.input, { marginBottom: 8 }]}
                                  placeholder="Enter last 5 chars (e.g. 0-PKG)"
                                  value={manualCode}
                                  onChangeText={setManualCode}
                                  maxLength={5}
                                  autoCapitalize="characters"
                                />
                                <TouchableOpacity
                                  style={styles.verifyBtn}
                                  onPress={() => handleManualVerify(order)}
                                >
                                  <Text style={styles.primaryBtnText}>Verify & Tick</Text>
                                </TouchableOpacity>
                              </View>
                            )}
                          </View>
                        );
                      })}

                      <TouchableOpacity
                        style={[styles.completeBtn, !allScanned && styles.btnDisabled, { marginTop: 12 }]}
                        onPress={() => confirmGroupPickup(group)}
                      >
                        <CheckCircle2 color="#fff" size={18} />
                        <Text style={styles.primaryBtnText}>
                          {allScanned
                            ? `Confirm Pickup All (${group.orders.length}) & Navigate`
                            : `Scan Remaining (${group.orders.length - scannedCount}) to Pick Up`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      ) : (
        /* ==================== DROP-OFFS VIEW (NO PICKUP CLUTTER) ==================== */
        <View style={{ flex: 1 }}>
          {orderedDropoffs.length === 0 ? (
            <View style={styles.emptyBox}>
              <Package color="#94a3b8" size={40} />
              <Text style={styles.emptyTitle}>No Picked-Up Orders Yet</Text>
              <Text style={styles.emptySub}>Complete a store pickup first to unlock drop-offs.</Text>
            </View>
          ) : (
            <>
              {/* Route Order & GPS Optimization Header */}
              <View style={styles.routeHeader}>
                <View style={styles.switcherTopRow}>
                  <Text style={styles.switcherHeader}>
                    Drop-Off Route ({orderedDropoffs.length} {orderedDropoffs.length === 1 ? 'Stop' : 'Stops'})
                  </Text>
                  <TouchableOpacity
                    style={styles.planToggleBtn}
                    onPress={() => setShowRoutePlanner(!showRoutePlanner)}
                  >
                    <Text style={styles.planToggleText}>
                      {showRoutePlanner ? 'Hide Route List' : 'Reorder / Optimize'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {showRoutePlanner && (
                  <View style={styles.plannerPanel}>
                    <View style={styles.plannerActions}>
                      <TouchableOpacity style={styles.optimizeBtn} onPress={autoSortByGps} disabled={optimizing}>
                        {optimizing ? <ActivityIndicator size="small" color="#fff" /> : <Compass color="#fff" size={15} />}
                        <Text style={styles.plannerBtnText}>{optimizing ? 'Sorting...' : 'Auto-Sort by GPS'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.multiMapBtn} onPress={openMultiStopMaps}>
                        <Text style={styles.plannerBtnText}>Full Route in Maps</Text>
                      </TouchableOpacity>
                    </View>

                    {orderedDropoffs.map((job, idx) => {
                      const isSelected = job.id === activeDropoff?.id;
                      return (
                        <TouchableOpacity
                          key={job.id}
                          onPress={() => {
                            selectDropoff(job.id);
                            setShowRoutePlanner(false);
                          }}
                          style={[styles.reorderRow, isSelected && styles.reorderRowActive]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.reorderTitle} numberOfLines={1}>
                              {idx + 1}. {job.customerName} ({job.shopName})
                            </Text>
                            <Text style={styles.reorderAddr} numberOfLines={1}>
                              {job.dropoffAddress}
                            </Text>
                          </View>
                          <View style={styles.arrowGroup}>
                            <TouchableOpacity
                              disabled={idx === 0}
                              onPress={() => moveStop(idx, -1)}
                              style={[styles.arrowBtn, idx === 0 && styles.arrowDisabled]}
                            >
                              <ArrowUp color="#0f172a" size={15} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              disabled={idx === orderedDropoffs.length - 1}
                              onPress={() => moveStop(idx, 1)}
                              style={[styles.arrowBtn, idx === orderedDropoffs.length - 1 && styles.arrowDisabled]}
                            >
                              <ArrowDown color="#0f172a" size={15} />
                            </TouchableOpacity>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Active Drop-off Card (Pickup section completely removed) */}
              {activeDropoff && (
                <ScrollView contentContainerStyle={{ padding: 16 }}>
                  <View style={styles.card}>
                    <Text style={styles.dropoffBadge}>
                      DROP-OFF STOP #{orderedDropoffs.findIndex((o) => o.id === activeDropoff.id) + 1} OF {orderedDropoffs.length}
                    </Text>
                    <Text style={styles.title}>{activeDropoff.customerName}</Text>
                    <Text style={styles.address}>{activeDropoff.dropoffAddress}</Text>
                    <Text style={styles.detail}>
                      From: {activeDropoff.shopName} • {activeDropoff.itemsDescription} ({activeDropoff.weightKg} kg)
                    </Text>

                    <View style={[styles.rowGap, { marginTop: 14 }]}>
                      <TouchableOpacity
                        style={[styles.navBtn, { flex: 1 }]}
                        onPress={() => openMaps(activeDropoff.dropoffAddress)}
                      >
                        <Navigation color="#fff" size={15} />
                        <Text style={styles.navBtnText}>Navigate to Customer</Text>
                      </TouchableOpacity>
                      {activeDropoff.customerPhone && (
                        <TouchableOpacity
                          style={[styles.callBtn, { flex: 0.6 }]}
                          onPress={() => Linking.openURL(`tel:${activeDropoff.customerPhone}`)}
                        >
                          <Phone color="#fff" size={15} />
                          <Text style={styles.navBtnText}>Call</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.actionBox}>
                      <Text style={styles.label}>PROOF OF DELIVERY (PHOTO REQUIRED)</Text>

                      {podImage ? (
                        <View style={styles.podPreviewBox}>
                          <Image source={{ uri: podImage }} style={styles.podPreviewImg} />
                          <TouchableOpacity style={styles.retakeBtn} onPress={takePodPhoto}>
                            <RotateCcw color="#0f172a" size={15} />
                            <Text style={styles.retakeBtnText}>Retake Photo</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity style={styles.cameraBtn} onPress={takePodPhoto}>
                          <Camera color="#1d4ed8" size={20} />
                          <Text style={styles.cameraBtnText}>Take Proof of Delivery Photo</Text>
                        </TouchableOpacity>
                      )}

                      <TextInput
                        style={styles.input}
                        placeholder="Recipient Name / Left at Front Door"
                        value={recipientName}
                        onChangeText={setRecipientName}
                      />
                      {activeDropoff.requiresId && (
                        <TextInput
                          style={[styles.input, { borderColor: '#dc2626' }]}
                          placeholder="18+ RSA Check: Customer DOB (DD/MM/YYYY)"
                          value={dobCheck}
                          onChangeText={setDobCheck}
                        />
                      )}
                      <TouchableOpacity style={styles.completeBtn} onPress={completeDelivery}>
                        <CheckCircle2 color="#fff" size={18} />
                        <Text style={styles.primaryBtnText}>Complete Delivery</Text>
                      </TouchableOpacity>

                      <View style={styles.rtsBox}>
                        <Text style={styles.label}>DELIVERY ISSUE / RETURN TO SENDER</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="Issue reason (e.g. No answer, no ATL)"
                          value={rtsReason}
                          onChangeText={setRtsReason}
                        />
                        <TouchableOpacity style={styles.rtsBtn} onPress={triggerReturnToSender}>
                          <AlertTriangle color="#dc2626" size={16} />
                          <Text style={styles.rtsBtnText}>Return to Sender (+$12)</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </ScrollView>
              )}
            </>
          )}
        </View>
      )}

      {/* Barcode Scanner Modal */}
      <Modal visible={Boolean(scanningOrder)} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <View style={styles.camBanner}>
            <Text style={styles.camBannerText}>
              Scanning for: {scanningOrder?.customerName}
            </Text>
          </View>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['code128', 'qr', 'ean13'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
          <TouchableOpacity style={styles.closeCam} onPress={() => setScanningOrder(null)}>
            <Text style={styles.primaryBtnText}>Cancel Scanner</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f5f9' },
  modeBar: { flexDirection: 'row', backgroundColor: '#fff', padding: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  modeBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: '#f1f5f9' },
  modeBtnActive: { backgroundColor: '#0f172a' },
  modeText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  modeTextActive: { color: '#ffffff' },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 18, marginBottom: 16, elevation: 2 },
  emptyCard: { backgroundColor: '#fff', borderRadius: 18, padding: 24, alignItems: 'center', gap: 10 },
  pickupBadge: { alignSelf: 'flex-start', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '800', fontSize: 11, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginBottom: 6 },
  dropoffBadge: { alignSelf: 'flex-start', backgroundColor: '#f3e8ff', color: '#7e22ce', fontWeight: '800', fontSize: 11, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginBottom: 6 },
  title: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  detail: { fontSize: 13, color: '#475569', marginTop: 3 },
  address: { fontSize: 15, fontWeight: '600', color: '#1e293b', marginTop: 4 },
  stageBox: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  label: { fontSize: 11, fontWeight: '800', color: '#64748b', marginBottom: 8 },
  orderRow: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, padding: 12, marginBottom: 10 },
  orderRowScanned: { backgroundColor: '#ecfdf5', borderColor: '#10b981' },
  orderRowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tickCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#cbd5e1', justifyContent: 'center', alignItems: 'center' },
  tickCircleDone: { backgroundColor: '#059669' },
  tickNum: { fontSize: 12, fontWeight: '800', color: '#0f172a' },
  orderCustomer: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  orderSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  scannedTag: { fontSize: 10, fontWeight: '800', color: '#059669', backgroundColor: '#d1fae5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  scanRowActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  scanSmallBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#2563eb', paddingVertical: 9, borderRadius: 9 },
  scanSmallText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  manualSmallBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, backgroundColor: '#e2e8f0', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9 },
  manualSmallText: { color: '#0f172a', fontSize: 12, fontWeight: '700' },
  manualInline: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  verifyBtn: { backgroundColor: '#0f172a', paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  btnDisabled: { backgroundColor: '#94a3b8' },
  routeHeader: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingVertical: 10 },
  switcherTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16 },
  switcherHeader: { fontSize: 12, fontWeight: '800', color: '#475569', textTransform: 'uppercase' },
  planToggleBtn: { backgroundColor: '#eff6ff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  planToggleText: { fontSize: 12, fontWeight: '700', color: '#2563eb' },
  plannerPanel: { marginTop: 10, marginHorizontal: 16, padding: 12, backgroundColor: '#f8fafc', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  plannerActions: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  optimizeBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#2563eb', paddingVertical: 9, borderRadius: 10 },
  multiMapBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#059669', paddingVertical: 9, borderRadius: 10 },
  plannerBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  reorderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 8, borderRadius: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  reorderRowActive: { backgroundColor: '#dbeafe' },
  reorderTitle: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  reorderAddr: { fontSize: 11, color: '#64748b', marginTop: 1 },
  arrowGroup: { flexDirection: 'row', gap: 6, marginLeft: 8 },
  arrowBtn: { backgroundColor: '#e2e8f0', padding: 6, borderRadius: 8 },
  arrowDisabled: { opacity: 0.35 },
  rowGap: { flexDirection: 'row', gap: 8 },
  navBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#0f172a', padding: 12, borderRadius: 10 },
  callBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#0284c7', padding: 12, borderRadius: 10 },
  navBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  actionBox: { marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  cameraBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#eff6ff', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#2563eb', padding: 16, borderRadius: 12, marginBottom: 12 },
  cameraBtnText: { color: '#1d4ed8', fontWeight: '700', fontSize: 14 },
  podPreviewBox: { marginBottom: 12, alignItems: 'center' },
  podPreviewImg: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#e2e8f0' },
  retakeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, backgroundColor: '#e2e8f0', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  retakeBtnText: { color: '#0f172a', fontWeight: '600', fontSize: 12 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, padding: 12, marginBottom: 10, fontSize: 14, backgroundColor: '#ffffff' },
  primaryBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#2563eb', padding: 14, borderRadius: 12 },
  completeBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#059669', padding: 14, borderRadius: 12 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  rtsBox: { marginTop: 20, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#fee2e2' },
  rtsBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#ef4444', padding: 12, borderRadius: 12 },
  rtsBtnText: { color: '#dc2626', fontWeight: '700', fontSize: 13 },
  camBanner: { position: 'absolute', top: 50, left: 20, right: 20, zIndex: 10, backgroundColor: 'rgba(15,23,42,0.85)', padding: 12, borderRadius: 10, alignItems: 'center' },
  camBannerText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  closeCam: { position: 'absolute', bottom: 40, left: 20, right: 20, backgroundColor: '#dc2626', padding: 14, borderRadius: 12, alignItems: 'center' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#334155', marginTop: 12 },
  emptySub: { fontSize: 13, color: '#64748b', marginTop: 4, textAlign: 'center' },
});