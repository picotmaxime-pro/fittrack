import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { WorkoutProvider } from './contexts/WorkoutContext'
import Layout from './components/Layout'
import Home from './pages/Home'
import Auth from './pages/Auth'
import VerifyEmail from './pages/VerifyEmail'
import ResetPassword from './pages/ResetPassword'
import NewSession from './pages/NewSession'
import SessionDetail from './pages/SessionDetail'
import RunSession from './pages/RunSession'
import History from './pages/History'
import Settings from './pages/Settings'
import Programs from './pages/Programs'
import ProtectedRoute from './components/ProtectedRoute'

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <WorkoutProvider>
          <Router>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            {/* Routes publiques pour les emails transactionnels */}
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/" element={<Layout />}>
              <Route index element={
                <ProtectedRoute>
                  <Home />
                </ProtectedRoute>
              } />
              <Route path="/session/new" element={
                <ProtectedRoute>
                  <NewSession />
                </ProtectedRoute>
              } />
              <Route path="/session/:id" element={
                <ProtectedRoute>
                  <SessionDetail />
                </ProtectedRoute>
              } />
              <Route path="/run/:id" element={
                <ProtectedRoute>
                  <RunSession />
                </ProtectedRoute>
              } />
              <Route path="/history" element={
                <ProtectedRoute>
                  <History />
                </ProtectedRoute>
              } />
              <Route path="/programs" element={
                <ProtectedRoute>
                  <Programs />
                </ProtectedRoute>
              } />
              <Route path="/settings" element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              } />
            </Route>
          </Routes>
          </Router>
        </WorkoutProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
