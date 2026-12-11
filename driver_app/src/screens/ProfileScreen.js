import React, { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Image, Switch
} from 'react-native';
import { doc, updateDoc } from 'firebase/firestore';
import * as ImagePicker from 'expo-image-picker';
import { Camera, User, Truck, ShieldCheck, Save } from 'lucide-react-native';
import { db } from '../../firebase';

const DEFAULT_PREFS = {
  standard: true,
  alcoholRsa: false,
  heavyItems: false,
  cakesFragile: true,
  petSupplies: true,
};

export default function ProfileScreen({ profile, showToast }) {
  const [photo, setPhoto] = useState(profile.profilePhoto || null);
  const [prefs, setPrefs] = useState({ ...DEFAULT_PREFS, ...(profile.preferences || {}) });
  const [saving, setSaving] = useState(false);

  const pickProfilePhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        return showToast('Gallery permission is required to choose a profile photo.', 'error');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.25,
        base64: true,
      });
      if (!result.canceled && result.assets?.[0]?.base64) {
        const base64Img = `data:image/jpeg;base64,${result.assets[0].base64}`;
        setPhoto(base64Img);
        await updateDoc(doc(db, 'users', profile.id), { profilePhoto: base64Img });
        showToast('Profile photo updated!', 'success');
      }
    } catch (err) {
      showToast('Photo error: ' + err.message, 'error');
    }
  };

  const togglePref = (key) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const savePreferences = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.id), { preferences: prefs });
      showToast('Order preferences saved!', 'success');
    } catch (err) {
      showToast('Could not save preferences: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      {/* Driver Identity Card */}
      <View style={styles.profileCard}>
        <TouchableOpacity style={styles.avatarWrap} onPress={pickProfilePhoto}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <User color="#64748b" size={40} />
            </View>
          )}
          <View style={styles.cameraBadge}>
            <Camera color="#ffffff" size={14} />
          </View>
        </TouchableOpacity>

        <Text style={styles.name}>{profile.name}</Text>
        <Text style={styles.email}>{profile.email}</Text>

        <View style={styles.infoRow}>
          <View style={styles.infoPill}>
            <Truck color="#2563eb" size={14} />
            <Text style={styles.infoPillText}>{profile.vehicle || 'Standard Vehicle'}</Text>
          </View>
          <View style={styles.infoPill}>
            <ShieldCheck color="#059669" size={14} />
            <Text style={styles.infoPillText}>ABN: {profile.abn || 'Verified'}</Text>
          </View>
        </View>
      </View>

      {/* Order Preferences Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Preferred Delivery Types</Text>
        <Text style={styles.sectionSub}>
          Choose the types of jobs you prefer to receive from partner stores.
        </Text>

        {[
          { key: 'standard', label: 'Standard Retail Parcels', desc: 'Everyday boxes & bags under 20 kg' },
          { key: 'alcoholRsa', label: 'Alcohol & 18+ RSA Deliveries', desc: 'Dan Murphy’s & bottle shops (ID check)' },
          { key: 'cakesFragile', label: 'Cakes, Florists & Fragile', desc: 'Requires flat boot space & careful driving' },
          { key: 'petSupplies', label: 'Pet Food & Supplies', desc: 'Petbarn & local pet stores' },
          { key: 'heavyItems', label: 'Heavy / Bulky Items (20 kg+)', desc: 'Higher payout for heavy loads' },
        ].map((item) => (
          <View key={item.key} style={styles.prefRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.prefLabel}>{item.label}</Text>
              <Text style={styles.prefDesc}>{item.desc}</Text>
            </View>
            <Switch
              value={Boolean(prefs[item.key])}
              onValueChange={() => togglePref(item.key)}
              trackColor={{ false: '#cbd5e1', true: '#3b82f6' }}
              thumbColor="#ffffff"
            />
          </View>
        ))}

        <TouchableOpacity style={styles.saveBtn} onPress={savePreferences} disabled={saving}>
          <Save color="#ffffff" size={17} />
          <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Preferences'}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f5f9' },
  profileCard: { backgroundColor: '#ffffff', borderRadius: 20, padding: 22, alignItems: 'center', marginBottom: 16, elevation: 2 },
  avatarWrap: { position: 'relative', marginBottom: 12 },
  avatarImg: { width: 92, height: 92, borderRadius: 46, borderWidth: 3, borderColor: '#2563eb' },
  avatarPlaceholder: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#e2e8f0', justifyContent: 'center', alignItems: 'center' },
  cameraBadge: { position: 'absolute', bottom: 0, right: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: '#2563eb', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#ffffff' },
  name: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  email: { fontSize: 13, color: '#64748b', marginTop: 2 },
  infoRow: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  infoPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  infoPillText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 18, elevation: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  sectionSub: { fontSize: 12, color: '#64748b', marginTop: 2, marginBottom: 14 },
  prefRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  prefLabel: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  prefDesc: { fontSize: 12, color: '#64748b', marginTop: 2 },
  saveBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#0f172a', padding: 14, borderRadius: 12, marginTop: 16 },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
});