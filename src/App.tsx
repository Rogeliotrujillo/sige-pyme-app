import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Screen, TransitionType, Product, Customer, Transaction, UserRole, CompanyConfig } from './types';
import * as api from './lib/api';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import POS from './components/POS';
import Customers from './components/Customers';
import Inventory from './components/Inventory';
import Login from './components/Login';
import Reports from './components/Reports';
import Settings from './components/Settings';

const defaultCompanyConfig: CompanyConfig = {
  name: 'Mini Super El Porvenir',
  ruc: '15562234-2-2026 DV 45',
  phone: '+507 264-5566',
  email: 'contacto@porvenir.pa',
  address: 'Vía España, Bella Vista, Edificio El Porvenir, Local 2A, Ciudad de Panamá',
  itbmsRate: 7,
  invoicePrefix: 'INV-88',
  invoiceSequence: 32,
  paymentMethods: {
    yappy: true,
    efectivo: true,
    tarjeta: true,
  },
};

// Navigation spec transition rules
const getTransition = (current: Screen, target: Screen): TransitionType => {
  if (current === 'customers') {
    if (target === 'dashboard') return 'push_back';
    if (target === 'inventory') return 'none';
    if (target === 'pos') return 'none';
  }
  if (current === 'dashboard') {
    if (target === 'inventory') return 'push';
    if (target === 'pos') return 'push';
    if (target === 'customers') return 'push';
    if (target === 'reports') return 'push';
    if (target === 'settings') return 'push';
  }
  if (current === 'inventory') {
    if (target === 'dashboard') return 'push_back';
    if (target === 'pos') return 'none';
    if (target === 'customers') return 'none';
  }
  if (current === 'pos') {
    if (target === 'dashboard') return 'push_back';
    if (target === 'inventory') return 'none';
    if (target === 'customers') return 'none';
  }
  return 'none';
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserRole | null>(null);
  const [users, setUsers] = useState<UserRole[]>([]);
  const [companyConfig, setCompanyConfig] = useState<CompanyConfig>(defaultCompanyConfig);

  const [currentScreen, setCurrentScreen] = useState<Screen>('login');
  const [transitionType, setTransitionType] = useState<TransitionType>('none');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const applyBootstrap = (data: api.BootstrapPayload) => {
    setCompanyConfig(data.companyConfig);
    setProducts(data.products);
    setCustomers(data.customers);
    setTransactions(data.transactions);
    setUsers(data.users);
  };

  const handleLogin = async (username: string, password: string) => {
    const { user } = await api.login(username, password);
    const data = await api.fetchBootstrap();
    applyBootstrap(data);
    setCurrentUser(user);
    if (user.role === 'Vendedor') {
      setCurrentScreen('pos');
    } else {
      setCurrentScreen('dashboard');
    }
  };

  const handleRegister = async (name: string, username: string, password: string) => {
    const { user } = await api.register(name, username, password);
    const data = await api.fetchBootstrap();
    applyBootstrap(data);
    setCurrentUser(user);
    setCurrentScreen('pos');
  };

  const handleLogout = () => {
    api.clearAuthToken();
    setCurrentUser(null);
    setUsers([]);
    setProducts([]);
    setCustomers([]);
    setTransactions([]);
    setCompanyConfig(defaultCompanyConfig);
    setCurrentScreen('login');
    setTransitionType('none');
  };

  const handleNavigate = (target: Screen, forcedTransition?: TransitionType) => {
    if (currentUser && currentUser.role === 'Vendedor' && ['inventory', 'reports', 'settings'].includes(target)) {
      alert('Acceso Denegado: Su cuenta con rol de Vendedor no tiene permisos para acceder a este módulo.');
      return;
    }

    const transition = forcedTransition ?? getTransition(currentScreen, target);
    setTransitionType(transition);
    setCurrentScreen(target);
  };

  const handleAddProduct = async (newProduct: Omit<Product, 'id' | 'demand'>) => {
    const created = await api.createProduct(newProduct);
    setProducts(prev => [created, ...prev]);
  };

  const handleDeleteProduct = async (id: string) => {
    await api.deleteProduct(id);
    setProducts(prev => prev.filter(p => p.id !== id));
  };

  const handleUpdateProduct = async (updatedProduct: Product) => {
    const saved = await api.updateProduct(updatedProduct);
    setProducts(prev => prev.map(p => (p.id === saved.id ? saved : p)));
  };

  const handleAddCustomer = async (newCustomer: {
    name: string;
    cedula: string;
    phone: string;
    email: string;
    location: string;
  }): Promise<Customer> => {
    const created = await api.createCustomer(newCustomer);
    setCustomers(prev => [created, ...prev]);
    return created;
  };

  const handleCheckout = async (payload: api.CheckoutPayload): Promise<Transaction> => {
    const result = await api.processCheckout(payload);
    applyBootstrap(result);
    return result.transaction;
  };

  const handleUpdateCompanyConfig = async (newConfig: CompanyConfig) => {
    const saved = await api.updateCompanyConfig(newConfig);
    setCompanyConfig(saved);
  };

  const handleAddUser = async (newUser: Omit<UserRole, 'id' | 'active'>) => {
    const created = await api.createUser(newUser);
    setUsers(prev => [...prev, created]);
  };

  const handleToggleUserStatus = async (id: string) => {
    try {
      const updated = await api.toggleUserStatus(id);
      setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
    } catch (err: any) {
      alert(err?.message || 'No se pudo cambiar el estado del usuario.');
    }
  };

  const handleUpdateUserRole = async (id: string, role: 'Admin' | 'Gerente' | 'Vendedor') => {
    try {
      const updated = await api.updateUserRole(id, role);
      setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
    } catch (err: any) {
      alert(err?.message || 'No se pudo actualizar el rol del usuario.');
    }
  };

  // Slide-in spring animations variants
  const animationVariants = {
    initial: (type: TransitionType) => {
      if (type === 'push') {
        return { x: '100vw', y: 0, opacity: 0.9 };
      }
      if (type === 'push_back') {
        return { x: '-100vw', y: 0, opacity: 0.9 };
      }
      if (type === 'slide_up') {
        return { x: 0, y: '100vh', opacity: 0.9 };
      }
      return { x: 0, y: 0, opacity: 1 };
    },
    animate: {
      x: 0,
      y: 0,
      opacity: 1,
      transition: {
        type: 'spring',
        stiffness: 260,
        damping: 30,
        mass: 1,
      },
    },
    exit: (type: TransitionType) => {
      if (type === 'push') {
        return { x: '-100vw', opacity: 0.8, transition: { duration: 0.3 } };
      }
      if (type === 'push_back') {
        return { x: '100vw', opacity: 0.8, transition: { duration: 0.3 } };
      }
      if (type === 'slide_up') {
        return { y: '-100vh', opacity: 0.8, transition: { duration: 0.3 } };
      }
      return { opacity: 0, transition: { duration: 0 } };
    },
  };

  if (!currentUser) {
    return <Login onLogin={handleLogin} onRegister={handleRegister} />;
  }

  return (
    <div className="bg-slate-50 text-on-background font-sans min-h-screen overflow-x-hidden">
      {/* Shared Sidebar */}
      <Sidebar
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        currentUser={currentUser}
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Panel Wrapper offset left by 64 on desktop */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        {/* Fixed Top Navigation Bar */}
        <Header
          currentScreen={currentScreen}
          onNavigate={handleNavigate}
          currentUser={currentUser}
          onLogout={handleLogout}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        {/* Dynamic Page Stage Container offset top by 16 (64px) for fixed header */}
        <main className="mt-16 p-4 sm:p-6 lg:p-10 flex-grow relative overflow-x-hidden">
          <AnimatePresence mode="wait" custom={transitionType}>
            <motion.div
              key={currentScreen}
              custom={transitionType}
              variants={animationVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="w-full h-full"
            >
              {currentScreen === 'dashboard' && (
                <Dashboard
                  onNavigate={handleNavigate}
                  transactions={transactions}
                  products={products}
                  customers={customers}
                  companyConfig={companyConfig}
                  onAddTransactionClick={() => handleNavigate('pos', 'slide_up')}
                />
              )}

              {currentScreen === 'pos' && (
                <POS
                  products={products}
                  customers={customers}
                  companyConfig={companyConfig}
                  currentUser={currentUser}
                  onNavigate={handleNavigate}
                  onCheckout={handleCheckout}
                  onAddCustomer={handleAddCustomer}
                />
              )}

              {currentScreen === 'customers' && (
                <Customers
                  customers={customers}
                  onNavigate={handleNavigate}
                  onAddCustomer={handleAddCustomer}
                />
              )}

              {currentScreen === 'inventory' && (
                <Inventory
                  products={products}
                  onNavigate={handleNavigate}
                  onAddProduct={handleAddProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onUpdateProduct={handleUpdateProduct}
                />
              )}

              {currentScreen === 'reports' && (
                <Reports
                  transactions={transactions}
                  products={products}
                  customers={customers}
                  onNavigate={handleNavigate}
                />
              )}

              {currentScreen === 'settings' && (
                <Settings
                  companyConfig={companyConfig}
                  onUpdateCompanyConfig={handleUpdateCompanyConfig}
                  users={users}
                  onAddUser={handleAddUser}
                  onToggleUserStatus={handleToggleUserStatus}
                  onUpdateUserRole={handleUpdateUserRole}
                  currentUser={currentUser}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Footer */}
        <footer className="px-4 sm:px-6 lg:px-10 py-5 border-t border-outline-variant/60 text-xs text-on-surface-variant font-medium flex flex-col sm:flex-row justify-between items-center gap-3 text-center sm:text-left bg-white">
          <p>© 2026 SIGE-PYME Gestión Empresarial Panamá. Todos los derechos reservados.</p>
          <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
            <a href="#" onClick={(e) => { e.preventDefault(); }} className="hover:text-primary hover:underline transition-colors">Términos de Uso</a>
            <a href="#" onClick={(e) => { e.preventDefault(); }} className="hover:text-primary hover:underline transition-colors">Privacidad de Datos</a>
            <a href="#" onClick={(e) => { e.preventDefault(); }} className="hover:text-primary hover:underline transition-colors">Soporte Técnico</a>
          </div>
        </footer>
      </div>
    </div>
  );
}
