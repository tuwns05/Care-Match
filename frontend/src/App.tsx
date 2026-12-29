import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AdminShell } from './layouts/AdminShell';
import { AppShell } from './layouts/AppShell';
import { AuthShell } from './layouts/AuthShell';
import { CaregiverShell } from './layouts/CaregiverShell';
import { AccountPage } from './pages/AccountPage';
import { ScheduledOffersPage } from './pages/caregiver/ScheduledOffersPage';
import { AdminBookingRulesPage } from './pages/admin/AdminBookingRulesPage';
import { AdminCaregiversPage } from './pages/admin/AdminCaregiversPage';
import { AdminServicesPage } from './pages/admin/AdminServicesPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminWalletPage } from './pages/admin/AdminWalletPage';
import { EkycPage } from './pages/auth/EkycPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { CaregiverBookingsPage } from './pages/caregiver/CaregiverBookingsPage';
import { CaregiverProfilePage } from './pages/caregiver/CaregiverProfilePage';
import { BookingPage } from './pages/BookingPage';
import { CustomerBookingsPage } from './pages/customer/CustomerBookingsPage';
import { PatientsPage } from './pages/customer/PatientsPage';
import { HomePage } from './pages/HomePage';
import { ServiceDetailPage } from './pages/ServiceDetailPage';
import { WalletPage } from './pages/WalletPage';
import { getRoleHomePath } from './types';

function HomeGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return null;
  }
  if (user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }
  return <HomePage />;
}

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
            <Route path="/" element={<HomeGate />} />
            <Route
              path="/booking"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <BookingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bookings"
              element={
                <ProtectedRoute roles={['CUSTOMER']}>
                  <CustomerBookingsPage />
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
                <ProtectedRoute roles={['CUSTOMER']}>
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
          </Route>

          <Route
            path="/ekyc"
            element={
              <ProtectedRoute roles={['CAREGIVER']}>
                <EkycPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/caregiver"
            element={
              <ProtectedRoute roles={['CAREGIVER']}>
                <CaregiverShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/caregiver/bookings" replace />} />
            <Route path="bookings" element={<CaregiverBookingsPage />} />
            <Route path="scheduled" element={<ScheduledOffersPage />} />
            <Route path="profile" element={<CaregiverProfilePage />} />
            <Route path="wallet" element={<WalletPage />} />
            <Route path="account" element={<AccountPage />} />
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
            <Route path="services" element={<AdminServicesPage />} />
            <Route path="booking-rules" element={<AdminBookingRulesPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="wallet" element={<AdminWalletPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
