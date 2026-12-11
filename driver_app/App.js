import React, { useEffect, useState } from 'react';
import {
  SafeAreaView, View, Text, TouchableOpacity, StyleSheet,
  Platform, StatusBar as RNStatusBar
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Truck, Briefcase, Navigation, LogOut, Clock, User } from 'lucide-react-native';
import { auth, db } from './firebase';

import LoginScreen from './src/screens/LoginScreen';
import JobsScreen from './src/screens/JobsScreen';
import ActiveJobScreen from './src/screens/ActiveJobScreen';
import ProfileScreen from './src/screens/ProfileScreen';

export default function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('jobs');
  const [toastMsg, setToastMsg] = useState(null);

  const showToast = (text, type = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3200);
  };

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
      <SafeAreaView style={styles.center}>
        <Truck color="#2563eb" size={36} />
        <Text style={{ marginTop: 10, color: '#475569', fontWeight: '600' }}>Loading SwiftDrop Driver...</Text>
      </SafeAreaView>
    );
  }

  if (!user) return <LoginScreen />;

  if (!profile || profile.role !== 'driver') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>Driver Account Required</Text>
        <Text style={styles.sub}>Please use the Web Portal for Admin or Shop accounts.</Text>
        <TouchableOpacity style={styles.logoutBtn} onPress={() => signOut(auth)}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (profile.status !== 'approved') {
    return (
      <SafeAreaView style={styles.center}>
        <View style={styles.pendingIcon}>
          <Clock color="#d97706" size={32} />
        </View>
        <Text style={styles.title}>Pending Admin Approval</Text>
        <Text style={styles.sub}>Your driver application ({profile.email}) is being verified.</Text>
        <TouchableOpacity style={styles.logoutBtn} onPress={() => signOut(auth)}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Truck color="#60a5fa" size={22} />
          <Text style={styles.headerTitle}>SwiftDrop Driver</Text>
        </View>
        <TouchableOpacity style={styles.signOutRow} onPress={() => signOut(auth)}>
          <LogOut color="#f87171" size={16} />
          <Text style={styles.headerLogout}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {toastMsg && (
        <View style={[styles.toast, toastMsg.type === 'error' ? styles.toastError : styles.toastSuccess]}>
          <Text style={styles.toastText}>{toastMsg.text}</Text>
        </View>
      )}

      <View style={{ flex: 1 }}>
        {tab === 'jobs' && (
          <JobsScreen profile={profile} showToast={showToast} onJobClaimed={() => setTab('active')} />
        )}
        {tab === 'active' && (
          <ActiveJobScreen profile={profile} showToast={showToast} />
        )}
        {tab === 'profile' && (
          <ProfileScreen profile={profile} showToast={showToast} />
        )}
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity style={[styles.tabBtn, tab === 'jobs' && styles.tabActive]} onPress={() => setTab('jobs')}>
          <Briefcase color={tab === 'jobs' ? '#2563eb' : '#64748b'} size={20} />
          <Text style={[styles.tabText, tab === 'jobs' && styles.tabTextActive]}>Available Jobs</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabBtn, tab === 'active' && styles.tabActive]} onPress={() => setTab('active')}>
          <Navigation color={tab === 'active' ? '#2563eb' : '#64748b'} size={20} />
          <Text style={[styles.tabText, tab === 'active' && styles.tabTextActive]}>Active Delivery</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabBtn, tab === 'profile' && styles.tabActive]} onPress={() => setTab('profile')}>
          <User color={tab === 'profile' ? '#2563eb' : '#64748b'} size={20} />
          <Text style={[styles.tabText, tab === 'profile' && styles.tabTextActive]}>Profile</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight : 0,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#f8fafc' },
  pendingIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#fef3c7', justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  sub: { fontSize: 13, color: '#64748b', textAlign: 'center', marginBottom: 20 },
  logoutBtn: { backgroundColor: '#0f172a', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 10 },
  logoutText: { color: '#fff', fontWeight: '700' },
  header: { backgroundColor: '#0f172a', paddingHorizontal: 18, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  signOutRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerLogout: { color: '#f87171', fontSize: 13, fontWeight: '700' },
  toast: { paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center' },
  toastSuccess: { backgroundColor: '#059669' },
  toastError: { backgroundColor: '#dc2626' },
  toastText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', gap: 4 },
  tabActive: { borderTopWidth: 3, borderTopColor: '#2563eb' },
  tabText: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  tabTextActive: { color: '#2563eb', fontWeight: '800' },
});