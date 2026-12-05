import React, { useState } from 'react';

interface LoginProps {
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (name: string, username: string, password: string) => Promise<void>;
}

const savedDeviceProfiles = [
  { username: 'admin', name: 'Sofía Montenegro', role: 'Admin' },
  { username: 'gerente', name: 'Carlos Ortega', role: 'Gerente' },
  { username: 'vendedor', name: 'Esteban Córdoba', role: 'Vendedor' },
] as const;

export default function Login({ onLogin, onRegister }: LoginProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const performLogin = async (userVal: string, passVal: string) => {
    setError('');
    if (!userVal.trim() || !passVal) {
      setError('Por favor, ingrese usuario y contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onLogin(userVal.trim(), passVal);
    } catch (err: any) {
      setError(err?.message || 'Credenciales inválidas o usuario inactivo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    void performLogin(username, password);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!regName.trim() || !regUsername.trim() || !regPassword) {
      setError('Por favor, complete todos los campos para crear su cuenta.');
      return;
    }
    if (regPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onRegister(regName.trim(), regUsername.trim(), regPassword);
    } catch (err: any) {
      setError(err?.message || 'No se pudo crear la cuenta.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickLogin = (profileUsername: string) => {
    const profilePass = `${profileUsername}123`;
    setMode('login');
    setUsername(profileUsername);
    setPassword(profilePass);
    void performLogin(profileUsername, profilePass);
  };

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Dynamic background shapes */}
      <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full bg-primary/5 blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full bg-tertiary/5 blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md bg-white rounded-3xl sm:rounded-[32px] border border-outline-variant/60 shadow-xl overflow-hidden p-5 sm:p-8 relative z-10">
        {/* Header Logo */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 bg-primary rounded-2xl flex items-center justify-center text-white shadow-lg shadow-primary/20 mb-4">
            <span className="material-symbols-outlined text-[32px] !font-bold">dashboard</span>
          </div>
          <h1 className="font-sans font-black text-2xl text-primary tracking-tight">SIGE-PYME</h1>
          <p className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider mt-1.5">
            Sistema de Gestión de Ventas e Inventario
          </p>
        </div>

        {/* Auth Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl mb-6 border border-outline-variant/40">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer font-sans ${
              mode === 'login'
                ? 'bg-white text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer font-sans ${
              mode === 'register'
                ? 'bg-white text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Crear Cuenta
          </button>
        </div>

        {error && (
          <div className="mb-5 p-4 bg-error-container/10 border border-error/20 rounded-2xl text-error text-xs font-bold font-sans flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
            <span>{error}</span>
          </div>
        )}

        {mode === 'login' ? (
          <>
            {/* Login Form */}
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-2 font-sans">
                  Nombre de Usuario
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/70 text-[18px]">
                    person
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="Ej. admin, gerente, vendedor"
                    disabled={isSubmitting}
                    className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-3 pl-11 pr-4 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-2 font-sans">
                  Contraseña
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/70 text-[18px]">
                    lock
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={isSubmitting}
                    className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-3 pl-11 pr-4 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-primary hover:bg-primary-container text-white py-3.5 rounded-xl font-bold text-sm hover:shadow-lg hover:shadow-primary/10 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-primary/5 font-sans mt-2 disabled:opacity-60"
              >
                {isSubmitting ? 'Iniciando Sesión...' : 'Iniciar Sesión'}
              </button>
            </form>

            {/* Saved Device Profiles */}
            <div className="mt-7 pt-6 border-t border-outline-variant/40">
              <p className="text-[10px] font-black text-on-surface-variant text-center uppercase tracking-wider mb-4 font-sans">
                Perfiles guardados en este dispositivo
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {savedDeviceProfiles.map(user => (
                  <button
                    key={user.username}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleQuickLogin(user.username)}
                    className="flex sm:flex-col items-center sm:justify-center gap-3 sm:gap-0 p-3 bg-surface-container-low hover:bg-primary/5 border border-outline-variant/40 hover:border-primary/30 rounded-2xl transition-all cursor-pointer group disabled:opacity-60 text-left sm:text-center"
                  >
                    <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0 group-hover:scale-105 transition-transform">
                      {user.role[0]}
                    </div>
                    <div className="min-w-0 sm:w-full">
                      <span className="block text-[11px] sm:text-[10px] font-bold text-on-surface sm:mt-2 font-sans truncate">{user.name}</span>
                      <span className="block text-[9px] font-semibold text-on-surface-variant font-mono mt-0.5">{user.role}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          /* Register Form */
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-1.5 font-sans">
                Nombre Completo
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/70 text-[18px]">
                  badge
                </span>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={e => setRegName(e.target.value)}
                  placeholder="Ej. Ana Martínez"
                  disabled={isSubmitting}
                  className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-2.5 pl-11 pr-4 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-1.5 font-sans">
                Nombre de Usuario
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/70 text-[18px]">
                  person
                </span>
                <input
                  type="text"
                  required
                  value={regUsername}
                  onChange={e => setRegUsername(e.target.value)}
                  placeholder="Ej. amartinez"
                  disabled={isSubmitting}
                  className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-2.5 pl-11 pr-4 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-1.5 font-sans">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  value={regPassword}
                  onChange={e => setRegPassword(e.target.value)}
                  placeholder="Mín. 6 caracteres"
                  disabled={isSubmitting}
                  className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-2.5 px-3 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-on-surface-variant uppercase tracking-wider mb-1.5 font-sans">
                  Confirmar
                </label>
                <input
                  type="password"
                  required
                  value={regConfirm}
                  onChange={e => setRegConfirm(e.target.value)}
                  placeholder="Repite contraseña"
                  disabled={isSubmitting}
                  className="w-full bg-surface-container-low border border-outline-variant/60 rounded-xl py-2.5 px-3 text-xs font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-sans"
                />
              </div>
            </div>

            <p className="text-[10px] text-on-surface-variant bg-slate-50 border border-outline-variant/40 rounded-xl px-3 py-2 font-sans">
              Las cuentas nuevas se registran con rol de <strong>Vendedor</strong>. Un Administrador puede cambiar el rol luego en Configuración.
            </p>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-primary hover:bg-primary-container text-white py-3.5 rounded-xl font-bold text-sm hover:shadow-lg hover:shadow-primary/10 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-primary/5 font-sans mt-1 disabled:opacity-60"
            >
              {isSubmitting ? 'Creando Cuenta...' : 'Crear Cuenta e Ingresar'}
            </button>
          </form>
        )}
      </div>

      <p className="text-xs text-on-surface-variant/60 font-sans mt-6 text-center px-4">
        © 2026 SIGE-PYME Panamá · Gestión Empresarial de PYMEs
      </p>
    </div>
  );
}
