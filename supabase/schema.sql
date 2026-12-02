-- ============================================================================
-- SIGE-PYME | Esquema Completo de Base de Datos para Supabase (PostgreSQL)
-- Ejecutar este script completo en el SQL Editor de tu proyecto Supabase vacío.
-- ============================================================================

-- Extensión para generación de UUIDs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLAS PRINCIPALES
-- ============================================================================

-- Configuración general de la empresa y facturación (fila única id = 1)
CREATE TABLE IF NOT EXISTS public.company_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL DEFAULT 'Mini Super El Porvenir',
  ruc text NOT NULL DEFAULT '15562234-2-2026 DV 45',
  phone text NOT NULL DEFAULT '+507 264-5566',
  email text NOT NULL DEFAULT 'contacto@porvenir.pa',
  address text NOT NULL DEFAULT 'Vía España, Bella Vista, Edificio El Porvenir, Local 2A, Ciudad de Panamá',
  logo text,
  itbms_rate numeric(5,2) NOT NULL DEFAULT 7.00 CHECK (itbms_rate >= 0),
  invoice_prefix text NOT NULL DEFAULT 'INV-88',
  invoice_sequence integer NOT NULL DEFAULT 32 CHECK (invoice_sequence >= 1),
  payment_yappy_enabled boolean NOT NULL DEFAULT true,
  payment_efectivo_enabled boolean NOT NULL DEFAULT true,
  payment_tarjeta_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Usuarios y roles del sistema
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('Admin', 'Gerente', 'Vendedor')),
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Catálogo de productos e inventario
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  category text NOT NULL,
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stock integer NOT NULL DEFAULT 10 CHECK (min_stock >= 0),
  max_stock integer NOT NULL DEFAULT 100 CHECK (max_stock >= 0),
  supplier text NOT NULL DEFAULT 'Proveedor Local',
  demand text NOT NULL DEFAULT 'Normal' CHECK (demand IN ('Alta Demanda', 'Bajo Stock', 'Normal')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Directorio de clientes
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  cedula text NOT NULL UNIQUE,
  phone text NOT NULL DEFAULT '+507 6000-0000',
  email text NOT NULL DEFAULT '',
  total_spent numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (total_spent >= 0),
  visits integer NOT NULL DEFAULT 0 CHECK (visits >= 0),
  average_ticket numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (average_ticket >= 0),
  status text NOT NULL DEFAULT 'Normal' CHECK (status IN ('VIP', 'Deuda Pendiente', 'Inactivo', 'Normal')),
  location text NOT NULL DEFAULT 'Ciudad de Panamá',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Productos frecuentes por cliente
CREATE TABLE IF NOT EXISTS public.customer_frequent_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  name text NOT NULL,
  detail text NOT NULL,
  is_top boolean NOT NULL DEFAULT false,
  purchase_count integer NOT NULL DEFAULT 1 CHECK (purchase_count >= 1),
  UNIQUE (customer_id, name)
);

-- Transacciones / Facturas emitidas en POS
CREATE TABLE IF NOT EXISTS public.transactions (
  id text PRIMARY KEY,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_initials text NOT NULL,
  customer_cedula text,
  date text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  subtotal numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  tax numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (tax >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('Yappy', 'Efectivo', 'Tarjeta')),
  status text NOT NULL DEFAULT 'Completado' CHECK (status IN ('Completado', 'Pendiente')),
  cash_received numeric(12,2),
  change_given numeric(12,2),
  seller_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  seller_role text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Detalle de productos por cada factura/transacción
CREATE TABLE IF NOT EXISTS public.transaction_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id text NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  product_code text NOT NULL,
  category text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(12,2) NOT NULL CHECK (line_total >= 0)
);

-- ============================================================================
-- 2. ÍNDICES DE RENDIMIENTO
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_products_code ON public.products (code);
CREATE INDEX IF NOT EXISTS idx_customers_cedula ON public.customers (cedula);
CREATE INDEX IF NOT EXISTS idx_customers_status ON public.customers (status);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON public.transactions (customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transaction_items_transaction_id ON public.transaction_items (transaction_id);
CREATE INDEX IF NOT EXISTS idx_customer_frequent_items_customer_id ON public.customer_frequent_items (customer_id);

-- ============================================================================
-- 3. TRIGGERS PARA UPDATED_AT AUTOMÁTICO
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_company_config_updated_at ON public.company_config;
CREATE TRIGGER trg_company_config_updated_at
  BEFORE UPDATE ON public.company_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. SEGURIDAD RLS (ROW LEVEL SECURITY)
-- Habilitado para bloquear acceso anónimo directo desde navegador;
-- El servidor backend usa SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================================

ALTER TABLE public.company_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_frequent_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 5. DATOS INICIALES (SEED)
-- ============================================================================

-- Configuración inicial de la empresa
INSERT INTO public.company_config (
  id, name, ruc, phone, email, address, itbms_rate, invoice_prefix, invoice_sequence,
  payment_yappy_enabled, payment_efectivo_enabled, payment_tarjeta_enabled
)
VALUES (
  1,
  'Mini Super El Porvenir',
  '15562234-2-2026 DV 45',
  '+507 264-5566',
  'contacto@porvenir.pa',
  'Vía España, Bella Vista, Edificio El Porvenir, Local 2A, Ciudad de Panamá',
  7.00,
  'INV-88',
  32,
  true,
  true,
  true
)
ON CONFLICT (id) DO NOTHING;

-- Usuarios iniciales (contraseñas por defecto: admin123, gerente123, vendedor123)
INSERT INTO public.users (username, name, role, password_hash, active)
VALUES
  (
    'admin',
    'Sofía Montenegro',
    'Admin',
    'scrypt:9348252e870abea5d5eb66139e5bf420:2eadaf1bfbb0ce29e83607ed1dc8becfaa59463311510a15321fe84f0eb134ebfac4585ac6ce71ff7cafd3bf94b29d10c9c6bc0945c4fa816d054959241e2d04',
    true
  ),
  (
    'gerente',
    'Carlos Ortega',
    'Gerente',
    'scrypt:5de0b806a0a6d67ae906e3c0092efebb:8203041d7a6e38eacb3d43f745c961a553170fe8677f6511c343d3bc5d18c5e8bf28308c7597ca0ae0f335d23ca4746213d888dc318191c0e61a27298fc9fbcf',
    true
  ),
  (
    'vendedor',
    'Esteban Córdoba',
    'Vendedor',
    'scrypt:ecbb09e6b352ee2e1766900298dec13e:0fe9b9ffce774f4aeee2c3ae76634513242a3687a002a87b61a32dceb3c92f767cfb04c9e0a9c342b45fb96a05b91841d27cdfd350a6b38d551e674ebde2133f',
    true
  )
ON CONFLICT (username) DO NOTHING;

-- Productos iniciales
INSERT INTO public.products (name, code, category, price, stock, min_stock, max_stock, supplier, demand)
VALUES
  ('Café Durán Tradicional 1lb', 'PD-012', 'Granos y Abarrotes', 5.85, 12, 10, 80, 'Café Durán S.A.', 'Alta Demanda'),
  ('Arroz Especial Pelín 5lb', 'PD-098', 'Granos y Abarrotes', 3.25, 5, 20, 120, 'Distribuidora Pelín Panamá', 'Bajo Stock'),
  ('Agua Brisa Mineral 500ml', 'PD-044', 'Bebidas', 0.85, 8, 15, 200, 'Coca-Cola FEMSA Panamá', 'Bajo Stock'),
  ('Leche Estrella Entera 1L', 'PD-102', 'Lácteos y Quesos', 1.65, 45, 15, 100, 'Estrella Azul S.A.', 'Normal'),
  ('Queso Amarillo Kraft 12 Slices', 'PD-108', 'Lácteos y Quesos', 2.95, 22, 8, 60, 'Kraft Foods Central', 'Normal'),
  ('Papitas Lays Original Familiar', 'PD-220', 'Snacks', 1.95, 65, 12, 100, 'PepsiCo Alimentos Panamá', 'Alta Demanda'),
  ('Desinfectante Clorox Original 1L', 'PD-305', 'Limpieza', 2.10, 18, 6, 50, 'Clorox de Panamá S.A.', 'Normal'),
  ('Cargador Rápido USB-C 20W', 'PD-882', 'Electrónicos', 12.99, 32, 5, 40, 'Tech Logistics Latam', 'Normal')
ON CONFLICT (code) DO NOTHING;

-- Clientes iniciales
INSERT INTO public.customers (name, cedula, phone, email, total_spent, visits, average_ticket, status, location)
VALUES
  ('Alejandro Morales', '8-842-1234', '+507 6234-5678', 'amorales@email.pa', 425.20, 24, 17.71, 'VIP', 'San Francisco, Ciudad de Panamá'),
  ('María Castillo', '4-112-987', '+507 6555-1212', 'mcastillo@porvenir.pa', 189.50, 12, 15.79, 'VIP', 'Bella Vista, Ciudad de Panamá'),
  ('Esteban Ortega', '8-755-432', '+507 6888-7766', 'eortega@constructora.pa', 312.00, 8, 39.00, 'Deuda Pendiente', 'La Chorrera, Panamá Oeste')
ON CONFLICT (cedula) DO NOTHING;

-- Productos frecuentes iniciales para los clientes semilla
INSERT INTO public.customer_frequent_items (customer_id, name, detail, is_top, purchase_count)
SELECT c.id, v.name, v.detail, v.is_top, v.purchase_count
FROM public.customers c
JOIN (
  VALUES
    ('8-842-1234', 'Café Durán Tradicional', 'Granos y Abarrotes', true, 12),
    ('8-842-1234', 'Leche Entera 1L', 'Lácteos', false, 8),
    ('4-112-987', 'Arroz Especial 5lb', 'Granos y Abarrotes', true, 7),
    ('4-112-987', 'Queso Amarillo', 'Lácteos', false, 5),
    ('8-755-432', 'Clorox Original 1L', 'Limpieza', true, 6)
) AS v(cedula, name, detail, is_top, purchase_count)
  ON c.cedula = v.cedula
ON CONFLICT (customer_id, name) DO NOTHING;

-- Transacciones iniciales
INSERT INTO public.transactions (id, customer_id, customer_name, customer_initials, customer_cedula, date, amount, subtotal, tax, payment_method, status)
VALUES
  (
    'INV-8829',
    NULL,
    'Ricardo Castillo',
    'RC',
    'PE-8-8888',
    '08 Jul, 11:45 AM',
    15.85,
    14.81,
    1.04,
    'Yappy',
    'Completado'
  ),
  (
    'INV-8830',
    (SELECT id FROM public.customers WHERE cedula = '8-842-1234' LIMIT 1),
    'Alejandro Morales',
    'AM',
    '8-842-1234',
    '08 Jul, 10:30 AM',
    15.20,
    14.21,
    0.99,
    'Efectivo',
    'Completado'
  ),
  (
    'INV-8831',
    NULL,
    'Jorge Pérez',
    'JP',
    'PE-8-8888',
    '08 Jul, 09:15 AM',
    22.40,
    20.93,
    1.47,
    'Tarjeta',
    'Completado'
  )
ON CONFLICT (id) DO NOTHING;
