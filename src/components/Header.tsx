import React from 'react';
import { Screen, TransitionType, UserRole } from '../types';

interface HeaderProps {
  currentScreen: Screen;
  onNavigate: (target: Screen, transition?: TransitionType) => void;
  currentUser: UserRole;
  onLogout: () => void;
  onOpenMobileMenu: () => void;
}

export default function Header({
  currentScreen,
  onNavigate,
  currentUser,
  onLogout,
  onOpenMobileMenu,
}: HeaderProps) {
  return (
    <header className="fixed top-0 right-0 left-0 lg:left-64 h-16 z-40 bg-white/85 backdrop-blur-md border-b border-outline-variant/60 flex justify-between items-center px-4 sm:px-6 lg:px-10 gap-3 transition-all duration-300">
      {/* Left: Mobile Menu Button + Search and Navigation */}
      <div className="flex items-center gap-3 sm:gap-6 flex-1 min-w-0 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú"
          className="lg:hidden p-2 -ml-1 rounded-xl text-on-surface hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[22px]">menu</span>
        </button>

        <span className="lg:hidden font-sans font-extrabold text-base text-primary tracking-tight truncate">
          SIGE-PYME
        </span>

        <div className="relative hidden sm:block w-full max-w-[260px] md:max-w-xs">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant/70 text-[20px]">
            search
          </span>
          <input
            type="text"
            placeholder="Buscar productos, clientes, facturas..."
            className="w-full bg-slate-50 border border-outline-variant/50 rounded-full py-1.5 pl-10 pr-4 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-sans"
          />
        </div>

        <div className="hidden xl:flex items-center gap-6 shrink-0">
          <a href="#" onClick={(e) => e.preventDefault()} className="text-primary font-bold text-xs pb-0.5 border-b-2 border-primary font-sans">
            Paneles activos
          </a>
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); onNavigate('reports'); }}
            className="text-on-surface-variant hover:text-primary font-bold text-xs transition-colors font-sans"
          >
            Estadísticas
          </a>
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('pos', 'slide_up')}
          className="bg-primary hover:bg-primary-container text-white px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-bold hover:shadow-lg hover:shadow-primary/10 transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer font-sans"
        >
          <span className="material-symbols-outlined text-[16px] !font-bold">add_circle</span>
          <span className="sm:hidden">Venta</span>
          <span className="hidden sm:inline">Nueva Venta Quick</span>
        </button>

        <div className="h-7 w-px bg-outline-variant/60 hidden sm:block"></div>

        <div className="flex items-center gap-2">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs border border-outline-variant/80 shadow-inner">
            {currentUser.name[0]}
          </div>
          <div className="hidden xl:block text-left">
            <p className="text-xs font-extrabold text-on-surface leading-tight">{currentUser.name}</p>
            <p className="text-[9px] text-primary font-bold uppercase tracking-wide mt-0.5">{currentUser.role} · Panamá</p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Cerrar Sesión"
            className="p-1.5 text-on-surface-variant hover:text-error hover:bg-error-container/20 rounded-lg transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
