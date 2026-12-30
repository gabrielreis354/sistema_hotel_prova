import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './routes/ProtectedRoute.js';
import { RequireRole } from './routes/RequireRole.js';
import { AppShell } from './components/AppShell.js';
import { LoginPage } from './features/auth/LoginPage.js';
import { GuestsListPage } from './features/guests/GuestsListPage.js';
import { GuestNewPage, GuestEditPage } from './features/guests/GuestFormPages.js';
import { GuestDetailPage } from './features/guests/GuestDetailPage.js';
import {
  NewReservationPage,
  ReservationDetailPage,
  ReservationReceiptPage,
  ReservationsListPage,
} from './features/reservations/index.js';
import { roomsReadRoutes, roomsAdminRoutes } from './routes/roomsRoutes.js';
import { AccountsListPage } from './features/accounts/AccountsListPage.js';
import { AccountPage } from './features/accounts/AccountPage.js';
import { IndicatorsPage } from './features/analytics/IndicatorsPage.js';
import { TodayPage } from './features/today/index.js';
import { FnrhSettingsPage, HotelSettingsPage, UserEditPage, UserNewPage, UsersListPage } from './features/settings/index.js';

/**
 * Árvore de rotas. Duas camadas de proteção: ProtectedRoute exige sessão; RequireRole exige
 * papel.
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            {/* Recepção e admin */}
            <Route element={<RequireRole allow={['ADMIN', 'RECEPTIONIST']} />}>
              <Route index element={<TodayPage />} />
              <Route path="reservas" element={<ReservationsListPage />} />
              <Route path="hospedes" element={<GuestsListPage />} />
              <Route path="hospedes/novo" element={<GuestNewPage />} />
              <Route path="hospedes/:id" element={<GuestDetailPage />} />
              <Route path="hospedes/:id/editar" element={<GuestEditPage />} />
              <Route path="reservas/nova" element={<NewReservationPage />} />
              <Route path="reservas/:id" element={<ReservationDetailPage />} />
              {/* Quartos e categorias: a recepção consulta (modo leitura), o admin altera. */}
              {roomsReadRoutes}
            </Route>

            {/* Comanda: recepção, admin e garçom */}
            <Route element={<RequireRole allow={['ADMIN', 'RECEPTIONIST', 'WAITER']} />}>
              <Route path="comanda" element={<AccountsListPage />} />
              <Route path="comanda/:id" element={<AccountPage />} />
            </Route>

            {/* Configurações: só admin */}
            <Route element={<RequireRole allow={['ADMIN']} />}>
              <Route path="indicadores" element={<IndicatorsPage />} />
              <Route path="config" element={<Navigate to="/config/hotel" replace />} />
              <Route path="config/hotel" element={<HotelSettingsPage />} />
              <Route path="config/fnrh" element={<FnrhSettingsPage />} />
              <Route path="config/usuarios" element={<UsersListPage />} />
              <Route path="config/usuarios/novo" element={<UserNewPage />} />
              <Route path="config/usuarios/:id/editar" element={<UserEditPage />} />
              {/* Escrita de quartos e categorias: espelha o requireRole('ADMIN') do backend. */}
              {roomsAdminRoutes}
            </Route>
          </Route>

          {/* Comprovante imprimível: fora do AppShell para a impressão sair só com a conta. */}
          <Route element={<RequireRole allow={['ADMIN', 'RECEPTIONIST']} />}>
            <Route path="reservas/:id/comprovante" element={<ReservationReceiptPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
