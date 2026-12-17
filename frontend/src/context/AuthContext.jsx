import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('ssm_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('ssm_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('ssm_token')));

  const refreshProfile = useCallback(async () => {
    if (!localStorage.getItem('ssm_token')) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/profile');
      setUser(res.data.user);
      localStorage.setItem('ssm_user', JSON.stringify(res.data.user));
    } catch {
      localStorage.removeItem('ssm_token');
      localStorage.removeItem('ssm_user');
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('ssm_token', res.data.token);
    localStorage.setItem('ssm_user', JSON.stringify(res.data.user));
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (name, email, password) => {
    const res = await api.post('/auth/register', { name, email, password });
    localStorage.setItem('ssm_token', res.data.token);
    localStorage.setItem('ssm_user', JSON.stringify(res.data.user));
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('ssm_token');
    localStorage.removeItem('ssm_user');
    setToken(null);
    setUser(null);
  };

  const canManage = user?.role === 'Admin' || user?.role === 'DevOps Engineer';
  const isAdmin = user?.role === 'Admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        canManage,
        isAdmin,
        login,
        register,
        logout,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
