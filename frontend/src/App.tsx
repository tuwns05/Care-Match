import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { AdminShell } from './layouts/AdminShell';
import { AppShell } from './layouts/AppShell';
import { AuthShell } from './layouts/AuthShell';
import { AccountPage } from './pages/AccountPage';
import { AdminCaregiversPage } from './pages/admin/AdminCaregiversPage';
import { AdminEkycPage } from './pages/admin/AdminEkycPage';
import { AdminServicesPage } from './pages/admin/AdminServicesPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminWalletPage } from './pages/admin/AdminWalletPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { CaregiverProfilePage } from './pages/caregiver/CaregiverProfilePage';
import { CaregiverBookingsPage } from './pages/caregiver/CaregiverBookingsPage';
import { EkycPage } from './pages/caregiver/EkycPage';
import { BookingPage } from './pages/BookingPage';
import { CaregiversPage } from './pages/CaregiversPage';
import { PatientsPage } from './pages/customer/PatientsPage';
import { HomePage } from './pages/HomePage';
import { ServiceDetailPage } from './pages/ServiceDetailPage';
import { WalletPage } from './pages/WalletPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AuthShell />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>

          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route
              path="/booking"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <BookingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/services/:id"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <ServiceDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/caregivers"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <CaregiversPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/account"
              element={
                <ProtectedRoute>
                  <AccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/wallet"
              element={
                <ProtectedRoute roles={['CUSTOMER', 'CAREGIVER']}>
                  <WalletPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patients"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <PatientsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/caregiver/profile"
              element={
                <ProtectedRoute roles={['CAREGIVER']}>
                  <CaregiverProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/caregiver/bookings"
              element={
                <ProtectedRoute roles={['CAREGIVER']}>
                  <CaregiverBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ekyc"
              element={
                <ProtectedRoute roles={['CAREGIVER']}>
                  <EkycPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <AdminShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/admin/caregivers" replace />} />
            <Route path="caregivers" element={<AdminCaregiversPage />} />
            <Route path="ekyc" element={<AdminEkycPage />} />
            <Route path="services" element={<AdminServicesPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="wallet" element={<AdminWalletPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
