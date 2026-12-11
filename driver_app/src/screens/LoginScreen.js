import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Truck } from 'lucide-react-native';
import { auth, db } from '../../firebase';

export default function LoginScreen() {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [abn, setAbn] = useState('');
  const [vehicle, setVehicle] = useState('SUV / Hatchback');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    if (!email || !password) return Alert.alert('Missing fields', 'Please enter your email and password.');
    setBusy(true);
    try {
      if (isRegister) {
        if (!name || !abn) {
          setBusy(false);
          return Alert.alert('Missing fields', 'Please enter your full name and Australian ABN.');
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await setDoc(doc(db, 'users', cred.user.uid), {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          role: 'driver',
          status: 'pending_approval',
          abn: abn.trim(),
          vehicle: vehicle.trim(),
          isOnline: false,
          createdAt: serverTimestamp(),
        });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      Alert.alert('Authentication Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconBadge}>
          <Truck color="#ffffff" size={28} />
        </View>
        <Text style={styles.brand}>SwiftDrop Driver</Text>
        <Text style={styles.subtitle}>
          {isRegister ? 'Apply to drive in Melbourne' : 'Sign in with your approved driver account'}
        </Text>

        {isRegister && (
          <>
            <TextInput style={styles.input} placeholder="Full Name" value={name} onChangeText={setName} />
            <TextInput style={styles.input} placeholder="Australian ABN (11 digits)" value={abn} onChangeText={setAbn} keyboardType="numeric" />
            <TextInput style={styles.input} placeholder="Vehicle Type (e.g. Sedan, SUV, Van)" value={vehicle} onChangeText={setVehicle} />
          </>
        )}

        <TextInput
          style={styles.input}
          placeholder="Email address"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={busy}>
          <Text style={styles.buttonText}>{busy ? 'Please wait...' : isRegister ? 'Submit Driver Application' : 'Sign In'}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setIsRegister(!isRegister)} style={styles.switchBtn}>
          <Text style={styles.switchText}>
            {isRegister ? 'Already have an account? Sign In' : 'New driver? Apply here'}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#ffffff', borderRadius: 24, padding: 24 },
  iconBadge: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#2563eb', justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  brand: { fontSize: 26, fontWeight: '800', color: '#0f172a' },
  subtitle: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 20 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, padding: 12, marginBottom: 12, fontSize: 14, backgroundColor: '#f8fafc' },
  button: { backgroundColor: '#2563eb', padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  switchBtn: { marginTop: 16, alignItems: 'center' },
  switchText: { color: '#2563eb', fontSize: 13, fontWeight: '600' },
});