import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ============================================================================
// Types
// ============================================================================

export type Role = 'Admin' | 'Gerente' | 'Vendedor';
export type PaymentMethod = 'Yappy' | 'Efectivo' | 'Tarjeta';
export type CustomerStatus = 'VIP' | 'Deuda Pendiente' | 'Inactivo' | 'Normal';

interface UserRecord {
  id: string;
  username: string;
  name: string;
  role: Role;
  password_hash: string;
  active: boolean;
}

interface ProductRecord {
  id: string;
  name: string;
  code: string;
  category: string;
  price: number;
  stock: number;
  min_stock: number;
  max_stock: number;
  supplier: string;
  demand: 'Alta Demanda' | 'Bajo Stock' | 'Normal';
}

interface CustomerFrequentItemRecord {
  id?: string;
  customer_id: string;
  product_id?: string | null;
  name: string;
  detail: string;
  is_top: boolean;
  purchase_count: number;
}

interface CustomerRecord {
  id: string;
  name: string;
  cedula: string;
  phone: string;
  email: string;
  total_spent: number;
  visits: number;
  average_ticket: number;
  status: CustomerStatus;
  location: string;
}

interface TransactionRecord {
  id: string;
  customer_id?: string | null;
  customer_name: string;
  customer_initials: string;
  customer_cedula?: string | null;
  date: string;
  amount: number;
  subtotal: number;
  tax: number;
  payment_method: PaymentMethod;
  status: 'Completado' | 'Pendiente';
  cash_received?: number | null;
  change_given?: number | null;
  seller_id?: string | null;
  seller_role?: string | null;
  created_at?: string;
}

interface TransactionItemRecord {
  id?: string;
  transaction_id: string;
  product_id?: string | null;
  product_name: string;
  product_code: string;
  category: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface CompanyConfigRecord {
  id: number;
  name: string;
  ruc: string;
  phone: string;
  email: string;
  address: string;
  logo?: string | null;
  itbms_rate: number;
  invoice_prefix: string;
  invoice_sequence: number;
  payment_yappy_enabled: boolean;
  payment_efectivo_enabled: boolean;
  payment_tarjeta_enabled: boolean;
}

interface AuthTokenPayload {
  uid: string;
  username: string;
  role: Role;
  name: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthTokenPayload;
}

// ============================================================================
// Environment, Password & Stateless Token Utilities
// ============================================================================

function readEnv(name: string): string | undefined {
  const fromProcess = typeof process !== 'undefined' && process.env ? process.env[name] : undefined;
  if (fromProcess && fromProcess.trim()) return fromProcess;
  try {
    const netlifyEnv = (globalThis as { Netlify?: { env?: { get?: (k: string) => string | undefined } } }).Netlify?.env;
    const fromNetlify = netlifyEnv?.get?.(name);
    if (fromNetlify && fromNetlify.trim()) return fromNetlify;
  } catch {
    // ignore if Netlify global is unavailable
  }
  return fromProcess;
}

function cleanEnv(val: string | undefined): string {
  return (val || '').trim().replace(/^['"]|['"]$/g, '');
}

function normalizeSupabaseUrl(raw: string | undefined): { url: string | null; invalidReason?: string } {
  let cleaned = cleanEnv(raw);
  if (!cleaned) return { url: null };

  // Strip accidental "SUPABASE_URL=" prefix if user pasted the key=value pair
  cleaned = cleaned.replace(/^SUPABASE_URL\s*=\s*/i, '').trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
  if (!cleaned) return { url: null };

  if (/^(postgres|postgresql):\/\//i.test(cleaned)) {
    return {
      url: null,
      invalidReason: 'SUPABASE_URL tiene una cadena PostgreSQL. Usa la Project URL HTTPS de Supabase (ej. https://tuproyecto.supabase.co).',
    };
  }

  const dashMatch = cleaned.match(/^https?:\/\/(?:app\.)?supabase\.com\/dashboard\/project\/([a-z0-9-]+)/i);
  if (dashMatch) {
    return { url: `https://${dashMatch[1]}.supabase.co` };
  }

  if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        url: null,
        invalidReason: 'El valor de SUPABASE_URL no usa http/https. Debe tener formato https://<proyecto>.supabase.co.',
      };
    }
    return { url: parsed.origin };
  } catch {
    return {
      url: null,
      invalidReason: 'El valor de SUPABASE_URL en las variables de entorno no es una URL válida (debe ser https://<proyecto>.supabase.co).',
    };
  }
}

let ephemeralSessionSecret: string | null = null;

// Derive a deterministic signing key from SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY
// so Bearer tokens verify consistently across stateless Netlify Function invocations.
function getSessionSecret(): string {
  const explicit = cleanEnv(readEnv('SESSION_SECRET'));
  if (explicit) return explicit;
  const supabaseKey = cleanEnv(readEnv('SUPABASE_SERVICE_ROLE_KEY') || readEnv('SUPABASE_SERVICE_KEY'));
  if (supabaseKey) {
    return crypto
      .createHmac('sha256', 'sige-pyme-session-v1')
      .update(supabaseKey)
      .digest('hex');
  }
  if (!ephemeralSessionSecret) {
    ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSessionSecret;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function signToken(payload: AuthTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// ============================================================================
// Supabase Client + In-Memory Fallback Store (Local / Non-Serverless Only)
// ============================================================================

function formatSupabaseError(error: any, fallbackMessage: string): string {
  const code = String(error?.code || '');
  const msg = String(error?.message || '');
  console.error('[Supabase Error]', { code, message: msg, hint: error?.hint });

  if (code === 'PGRST205' || code === '42P01' || /schema cache|does not exist|relation .* does not exist/i.test(msg)) {
    return 'Las tablas no existen aún en Supabase. Ejecuta el script SQL completo en el SQL Editor de tu proyecto.';
  }
  if (code === 'PGRST301' || /invalid api key|jwt|unauthorized|apikey/i.test(msg)) {
    return 'Credenciales de Supabase inválidas. Verifica SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.';
  }
  if (/fetch failed|enotfound|econnrefused|unexpected token|not valid json|html/i.test(msg)) {
    return 'No se pudo conectar con SUPABASE_URL. Verifica que la URL tenga formato https://<proyecto>.supabase.co.';
  }
  return fallbackMessage;
}

let cachedSupabaseSig = '';
let cachedSupabaseClient: SupabaseClient | null = null;

function resolveSupabase(): {
  client: SupabaseClient | null;
  missingKeys: string[];
  configError: string | null;
} {
  const rawUrl = cleanEnv(
    readEnv('SUPABASE_URL') || readEnv('NEXT_PUBLIC_SUPABASE_URL') || readEnv('VITE_SUPABASE_URL')
  );
  const rawKey = cleanEnv(
    readEnv('SUPABASE_SERVICE_ROLE_KEY') || readEnv('SUPABASE_SERVICE_KEY')
  ).replace(/^SUPABASE_SERVICE_ROLE_KEY\s*=\s*/i, '').trim().replace(/^['"]|['"]$/g, '');

  const missingKeys: string[] = [];
  if (!rawUrl) missingKeys.push('SUPABASE_URL');
  if (!rawKey) missingKeys.push('SUPABASE_SERVICE_ROLE_KEY');

  if (missingKeys.length > 0) {
    return {
      client: null,
      missingKeys,
      configError: `Este deploy de Netlify aún no recibe: ${missingKeys.join(' y ')}. Verifica que el contexto "Production" tenga valor (en "4 deploy contexts"), desmarca "Contains secret values" si es necesario y ejecuta Deploys → Trigger deploy → Clear cache and deploy site.`,
    };
  }

  const parsed = normalizeSupabaseUrl(rawUrl);
  if (!parsed.url) {
    return {
      client: null,
      missingKeys: [],
      configError: parsed.invalidReason || 'El valor de SUPABASE_URL no es válido.',
    };
  }

  const sig = `${parsed.url}|${rawKey}`;
  if (!cachedSupabaseClient || cachedSupabaseSig !== sig) {
    cachedSupabaseClient = createClient(parsed.url, rawKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedSupabaseSig = sig;
  }

  return {
    client: cachedSupabaseClient,
    missingKeys: [],
    configError: null,
  };
}

function getSupabase(): SupabaseClient | null {
  return resolveSupabase().client;
}

function isServerlessRuntime(): boolean {
  return Boolean(
    readEnv('NETLIFY') === 'true' ||
    readEnv('AWS_LAMBDA_FUNCTION_NAME') ||
    readEnv('LAMBDA_TASK_ROOT')
  );
}

const fallbackStore = {
  companyConfig: {
    id: 1,
    name: 'Mini Super El Porvenir',
    ruc: '15562234-2-2026 DV 45',
    phone: '+507 264-5566',
    email: 'contacto@porvenir.pa',
    address: 'Vía España, Bella Vista, Edificio El Porvenir, Local 2A, Ciudad de Panamá',
    logo: null,
    itbms_rate: 7,
    invoice_prefix: 'INV-88',
    invoice_sequence: 32,
    payment_yappy_enabled: true,
    payment_efectivo_enabled: true,
    payment_tarjeta_enabled: true,
  } as CompanyConfigRecord,
  users: [
    {
      id: 'u-1',
      username: 'admin',
      name: 'Sofía Montenegro',
      role: 'Admin',
      password_hash: 'scrypt:9348252e870abea5d5eb66139e5bf420:2eadaf1bfbb0ce29e83607ed1dc8becfaa59463311510a15321fe84f0eb134ebfac4585ac6ce71ff7cafd3bf94b29d10c9c6bc0945c4fa816d054959241e2d04',
      active: true,
    },
    {
      id: 'u-2',
      username: 'gerente',
      name: 'Carlos Ortega',
      role: 'Gerente',
      password_hash: 'scrypt:5de0b806a0a6d67ae906e3c0092efebb:8203041d7a6e38eacb3d43f745c961a553170fe8677f6511c343d3bc5d18c5e8bf28308c7597ca0ae0f335d23ca4746213d888dc318191c0e61a27298fc9fbcf',
      active: true,
    },
    {
      id: 'u-3',
      username: 'vendedor',
      name: 'Esteban Córdoba',
      role: 'Vendedor',
      password_hash: 'scrypt:ecbb09e6b352ee2e1766900298dec13e:0fe9b9ffce774f4aeee2c3ae76634513242a3687a002a87b61a32dceb3c92f767cfb04c9e0a9c342b45fb96a05b91841d27cdfd350a6b38d551e674ebde2133f',
      active: true,
    },
  ] as UserRecord[],
  products: [
    { id: 'p-1', name: 'Café Durán Tradicional 1lb', code: 'PD-012', category: 'Granos y Abarrotes', price: 5.85, stock: 12, min_stock: 10, max_stock: 80, supplier: 'Café Durán S.A.', demand: 'Alta Demanda' },
    { id: 'p-2', name: 'Arroz Especial Pelín 5lb', code: 'PD-098', category: 'Granos y Abarrotes', price: 3.25, stock: 5, min_stock: 20, max_stock: 120, supplier: 'Distribuidora Pelín Panamá', demand: 'Bajo Stock' },
    { id: 'p-3', name: 'Agua Brisa Mineral 500ml', code: 'PD-044', category: 'Bebidas', price: 0.85, stock: 8, min_stock: 15, max_stock: 200, supplier: 'Coca-Cola FEMSA Panamá', demand: 'Bajo Stock' },
    { id: 'p-4', name: 'Leche Estrella Entera 1L', code: 'PD-102', category: 'Lácteos y Quesos', price: 1.65, stock: 45, min_stock: 15, max_stock: 100, supplier: 'Estrella Azul S.A.', demand: 'Normal' },
    { id: 'p-5', name: 'Queso Amarillo Kraft 12 Slices', code: 'PD-108', category: 'Lácteos y Quesos', price: 2.95, stock: 22, min_stock: 8, max_stock: 60, supplier: 'Kraft Foods Central', demand: 'Normal' },
    { id: 'p-6', name: 'Papitas Lays Original Familiar', code: 'PD-220', category: 'Snacks', price: 1.95, stock: 65, min_stock: 12, max_stock: 100, supplier: 'PepsiCo Alimentos Panamá', demand: 'Alta Demanda' },
    { id: 'p-7', name: 'Desinfectante Clorox Original 1L', code: 'PD-305', category: 'Limpieza', price: 2.10, stock: 18, min_stock: 6, max_stock: 50, supplier: 'Clorox de Panamá S.A.', demand: 'Normal' },
    { id: 'p-8', name: 'Cargador Rápido USB-C 20W', code: 'PD-882', category: 'Electrónicos', price: 12.99, stock: 32, min_stock: 5, max_stock: 40, supplier: 'Tech Logistics Latam', demand: 'Normal' },
  ] as ProductRecord[],
  customers: [
    { id: 'c-1', name: 'Alejandro Morales', cedula: '8-842-1234', phone: '+507 6234-5678', email: 'amorales@email.pa', total_spent: 425.20, visits: 24, average_ticket: 17.71, status: 'VIP', location: 'San Francisco, Ciudad de Panamá' },
    { id: 'c-2', name: 'María Castillo', cedula: '4-112-987', phone: '+507 6555-1212', email: 'mcastillo@porvenir.pa', total_spent: 189.50, visits: 12, average_ticket: 15.79, status: 'VIP', location: 'Bella Vista, Ciudad de Panamá' },
    { id: 'c-3', name: 'Esteban Ortega', cedula: '8-755-432', phone: '+507 6888-7766', email: 'eortega@constructora.pa', total_spent: 312.00, visits: 8, average_ticket: 39.00, status: 'Deuda Pendiente', location: 'La Chorrera, Panamá Oeste' },
  ] as CustomerRecord[],
  frequentItems: [
    { id: 'fi-1', customer_id: 'c-1', name: 'Café Durán Tradicional', detail: 'Granos y Abarrotes', is_top: true, purchase_count: 12 },
    { id: 'fi-2', customer_id: 'c-1', name: 'Leche Entera 1L', detail: 'Lácteos', is_top: false, purchase_count: 8 },
    { id: 'fi-3', customer_id: 'c-2', name: 'Arroz Especial 5lb', detail: 'Granos y Abarrotes', is_top: true, purchase_count: 7 },
    { id: 'fi-4', customer_id: 'c-2', name: 'Queso Amarillo', detail: 'Lácteos', is_top: false, purchase_count: 5 },
    { id: 'fi-5', customer_id: 'c-3', name: 'Clorox Original 1L', detail: 'Limpieza', is_top: true, purchase_count: 6 },
  ] as CustomerFrequentItemRecord[],
  transactions: [
    { id: 'INV-8829', customer_id: null, customer_name: 'Ricardo Castillo', customer_initials: 'RC', customer_cedula: 'PE-8-8888', date: '08 Jul, 11:45 AM', amount: 15.85, subtotal: 14.81, tax: 1.04, payment_method: 'Yappy', status: 'Completado' },
    { id: 'INV-8830', customer_id: 'c-1', customer_name: 'Alejandro Morales', customer_initials: 'AM', customer_cedula: '8-842-1234', date: '08 Jul, 10:30 AM', amount: 15.20, subtotal: 14.21, tax: 0.99, payment_method: 'Efectivo', status: 'Completado' },
    { id: 'INV-8831', customer_id: null, customer_name: 'Jorge Pérez', customer_initials: 'JP', customer_cedula: 'PE-8-8888', date: '08 Jul, 09:15 AM', amount: 22.40, subtotal: 20.93, tax: 1.47, payment_method: 'Tarjeta', status: 'Completado' },
  ] as TransactionRecord[],
  transactionItems: [
    { id: 'ti-1', transaction_id: 'INV-8830', product_id: 'p-1', product_name: 'Café Durán Tradicional 1lb', product_code: 'PD-012', category: 'Abarrotes', quantity: 2, unit_price: 5.85, line_total: 11.70 },
    { id: 'ti-2', transaction_id: 'INV-8830', product_id: 'p-4', product_name: 'Leche Estrella Entera 1L', product_code: 'PD-102', category: 'Lácteos', quantity: 2, unit_price: 1.75, line_total: 3.50 },
  ] as TransactionItemRecord[],
};

// ============================================================================
// DTO Mappers
// ============================================================================

function computeDemand(stock: number, minStock: number): 'Alta Demanda' | 'Bajo Stock' | 'Normal' {
  if (stock <= minStock) return 'Bajo Stock';
  if (stock > 50) return 'Alta Demanda';
  return 'Normal';
}

function mapCompanyConfig(row: CompanyConfigRecord) {
  return {
    name: row.name,
    ruc: row.ruc,
    phone: row.phone,
    email: row.email,
    address: row.address,
    logo: row.logo || undefined,
    itbmsRate: Number(row.itbms_rate),
    invoicePrefix: row.invoice_prefix,
    invoiceSequence: Number(row.invoice_sequence),
    paymentMethods: {
      yappy: Boolean(row.payment_yappy_enabled),
      efectivo: Boolean(row.payment_efectivo_enabled),
      tarjeta: Boolean(row.payment_tarjeta_enabled),
    },
  };
}

function mapUser(row: UserRecord) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    active: Boolean(row.active),
  };
}

function mapProduct(row: ProductRecord) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    category: row.category,
    price: Number(row.price),
    stock: Number(row.stock),
    minStock: Number(row.min_stock),
    maxStock: Number(row.max_stock),
    supplier: row.supplier,
    demand: row.demand,
  };
}

function mapTransaction(row: TransactionRecord) {
  return {
    id: row.id,
    customerName: row.customer_name,
    customerInitials: row.customer_initials,
    customerCedula: row.customer_cedula || undefined,
    date: row.date,
    amount: Number(row.amount),
    subtotal: Number(row.subtotal),
    tax: Number(row.tax),
    paymentMethod: row.payment_method,
    status: row.status,
    cashReceived: row.cash_received != null ? Number(row.cash_received) : undefined,
    changeGiven: row.change_given != null ? Number(row.change_given) : undefined,
    sellerRole: row.seller_role || undefined,
  };
}

function mapCustomers(
  customers: CustomerRecord[],
  frequentItems: CustomerFrequentItemRecord[],
  transactions: TransactionRecord[],
  transactionItems: TransactionItemRecord[]
) {
  return customers.map(c => {
    const custFreq = frequentItems
      .filter(f => f.customer_id === c.id)
      .sort((a, b) => Number(b.is_top) - Number(a.is_top) || b.purchase_count - a.purchase_count)
      .slice(0, 5)
      .map(f => ({
        name: f.name,
        detail: f.detail,
        isTop: Boolean(f.is_top),
      }));

    const custTx = transactions
      .filter(t => t.customer_id === c.id)
      .slice(0, 10)
      .map(t => {
        const items = transactionItems.filter(ti => ti.transaction_id === t.id);
        const primaryCat = items[0]?.category || 'General';
        const extraItemsCount = items.length > 1 ? items.length - 1 : undefined;
        return {
          date: t.date,
          invoice: t.id,
          amount: Number(t.amount),
          category: primaryCat,
          extraItemsCount,
        };
      });

    return {
      id: c.id,
      name: c.name,
      cedula: c.cedula,
      phone: c.phone,
      email: c.email,
      totalSpent: Number(c.total_spent),
      visits: Number(c.visits),
      averageTicket: Number(c.average_ticket),
      frequentItems: custFreq,
      purchaseHistory: custTx,
      status: c.status,
      location: c.location,
    };
  });
}

// ============================================================================
// Data Access Helpers (Supabase or Local Fallback)
// ============================================================================

async function getUserByUsername(username: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  const normalized = username.trim().toLowerCase();
  if (!supabase) {
    return fallbackStore.users.find(u => u.username.toLowerCase() === normalized) || null;
  }
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', normalized)
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(formatSupabaseError(error, 'Error al consultar usuario en base de datos.'), { cause: error });
  }
  return data as UserRecord | null;
}

async function getUserById(id: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) {
    return fallbackStore.users.find(u => u.id === id) || null;
  }
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', id)
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(formatSupabaseError(error, 'Error al verificar usuario.'), { cause: error });
  }
  return data as UserRecord | null;
}

async function fetchBootstrapData(role: Role) {
  const supabase = getSupabase();
  if (!supabase) {
    return {
      companyConfig: mapCompanyConfig(fallbackStore.companyConfig),
      products: fallbackStore.products.map(mapProduct),
      customers: mapCustomers(
        fallbackStore.customers,
        fallbackStore.frequentItems,
        fallbackStore.transactions,
        fallbackStore.transactionItems
      ),
      transactions: fallbackStore.transactions.map(mapTransaction),
      users: role === 'Admin' || role === 'Gerente' ? fallbackStore.users.map(mapUser) : [],
    };
  }

  const [configRes, productsRes, customersRes, freqRes, txRes, txItemsRes, usersRes] = await Promise.all([
    supabase.from('company_config').select('*').eq('id', 1).maybeSingle(),
    supabase.from('products').select('*').order('created_at', { ascending: false }),
    supabase.from('customers').select('*').order('created_at', { ascending: false }),
    supabase.from('customer_frequent_items').select('*'),
    supabase.from('transactions').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('transaction_items').select('*'),
    role === 'Admin' || role === 'Gerente'
      ? supabase.from('users').select('id, username, name, role, active, created_at').order('created_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (configRes.error) throw new Error(formatSupabaseError(configRes.error, 'Error al cargar configuración de empresa.'), { cause: configRes.error });
  if (productsRes.error) throw new Error(formatSupabaseError(productsRes.error, 'Error al cargar productos.'), { cause: productsRes.error });
  if (customersRes.error) throw new Error(formatSupabaseError(customersRes.error, 'Error al cargar clientes.'), { cause: customersRes.error });
  if (freqRes.error) throw new Error(formatSupabaseError(freqRes.error, 'Error al cargar productos frecuentes.'), { cause: freqRes.error });
  if (txRes.error) throw new Error(formatSupabaseError(txRes.error, 'Error al cargar transacciones.'), { cause: txRes.error });
  if (txItemsRes.error) throw new Error(formatSupabaseError(txItemsRes.error, 'Error al cargar detalle de transacciones.'), { cause: txItemsRes.error });
  if (usersRes.error) throw new Error(formatSupabaseError(usersRes.error, 'Error al cargar usuarios.'), { cause: usersRes.error });

  const configRow = (configRes.data as CompanyConfigRecord | null) || fallbackStore.companyConfig;
  const productRows = (productsRes.data || []) as ProductRecord[];
  const customerRows = (customersRes.data || []) as CustomerRecord[];
  const freqRows = (freqRes.data || []) as CustomerFrequentItemRecord[];
  const txRows = (txRes.data || []) as TransactionRecord[];
  const txItemRows = (txItemsRes.data || []) as TransactionItemRecord[];
  const userRows = (usersRes.data || []) as UserRecord[];

  return {
    companyConfig: mapCompanyConfig(configRow),
    products: productRows.map(mapProduct),
    customers: mapCustomers(customerRows, freqRows, txRows, txItemRows),
    transactions: txRows.map(mapTransaction),
    users: userRows.map(mapUser),
  };
}

// ============================================================================
// Express API App Factory
// ============================================================================

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // In Netlify/serverless environments, require Supabase credentials so data isn't lost across ephemeral containers.
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health') {
      next();
      return;
    }
    const { client, configError } = resolveSupabase();
    if (!client && isServerlessRuntime()) {
      res.status(503).json({
        error: configError || 'Faltan las variables SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en Netlify.',
      });
      return;
    }
    next();
  });

  async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesión requerida. Por favor inicie sesión.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sesión inválida o expirada.' });
      return;
    }

    try {
      const dbUser = await getUserById(payload.uid);
      if (!dbUser || !dbUser.active) {
        res.status(401).json({ error: 'Usuario inactivo o no encontrado.' });
        return;
      }
      req.authUser = {
        uid: dbUser.id,
        username: dbUser.username,
        role: dbUser.role,
        name: dbUser.name,
        exp: payload.exp,
      };
      next();
    } catch (err) {
      console.error('Auth verification error:', err);
      res.status(500).json({ error: 'No se pudo verificar la sesión.' });
    }
  }

  function requireRoles(...roles: Role[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ error: 'Acceso denegado: permisos insuficientes.' });
        return;
      }
      next();
    };
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    const { client, missingKeys } = resolveSupabase();
    res.json({
      ok: true,
      database: client ? 'supabase' : 'memory',
      missing: missingKeys,
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { username, password } = req.body ?? {};
      if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        res.status(400).json({ error: 'Por favor, ingrese usuario y contraseña.' });
        return;
      }

      const user = await getUserByUsername(username.trim());
      if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'Credenciales inválidas o usuario inactivo.' });
        return;
      }

      const payload: AuthTokenPayload = {
        uid: user.id,
        username: user.username,
        role: user.role,
        name: user.name,
        exp: Date.now() + 24 * 60 * 60 * 1000,
      };
      const token = signToken(payload);

      res.json({
        token,
        user: mapUser(user),
      });
    } catch (err: any) {
      console.error('Login error:', err?.message || err);
      res.status(500).json({ error: err?.message || 'Error al iniciar sesión.' });
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const { username, name, password } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || typeof username !== 'string' || !username.trim() || typeof password !== 'string') {
        res.status(400).json({ error: 'Complete nombre, usuario y contraseña.' });
        return;
      }

      const cleanName = name.trim();
      const cleanUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
        res.status(400).json({ error: 'El usuario debe tener entre 3 y 30 caracteres (letras, números, punto o guion).' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
        return;
      }

      const passwordHash = hashPassword(password);
      // Public self-registration always assigns least-privilege Vendedor role
      const assignedRole: Role = 'Vendedor';

      let createdUser: UserRecord;
      const supabase = getSupabase();
      if (!supabase) {
        if (fallbackStore.users.some(u => u.username.toLowerCase() === cleanUsername)) {
          res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
          return;
        }
        createdUser = {
          id: `u-${Date.now()}`,
          username: cleanUsername,
          name: cleanName,
          role: assignedRole,
          password_hash: passwordHash,
          active: true,
        };
        fallbackStore.users.push(createdUser);
      } else {
        const { data, error } = await supabase
          .from('users')
          .insert({
            username: cleanUsername,
            name: cleanName,
            role: assignedRole,
            password_hash: passwordHash,
            active: true,
          })
          .select('*')
          .single();

        if (error) {
          if (error.code === '23505') {
            res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
            return;
          }
          throw new Error(formatSupabaseError(error, 'No se pudo crear la cuenta.'), { cause: error });
        }
        createdUser = data as UserRecord;
      }

      const payload: AuthTokenPayload = {
        uid: createdUser.id,
        username: createdUser.username,
        role: createdUser.role,
        name: createdUser.name,
        exp: Date.now() + 24 * 60 * 60 * 1000,
      };
      const token = signToken(payload);

      res.status(201).json({
        token,
        user: mapUser(createdUser),
      });
    } catch (err: any) {
      console.error('Register error:', err?.message || err);
      res.status(500).json({ error: err?.message || 'No se pudo crear la cuenta.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const u = req.authUser!;
    res.json({
      id: u.uid,
      username: u.username,
      name: u.name,
      role: u.role,
      active: true,
    });
  });

  app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const data = await fetchBootstrapData(req.authUser!.role);
      res.json(data);
    } catch (err: any) {
      console.error('Bootstrap error:', err?.message || err);
      res.status(500).json({ error: err?.message || 'No se pudieron cargar los datos del sistema.' });
    }
  });

  // Products CRUD
  app.post('/api/products', requireAuth, requireRoles('Admin', 'Gerente'), async (req: Request, res: Response) => {
    try {
      const { name, code, category, price, stock, minStock, maxStock, supplier } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || typeof code !== 'string' || !code.trim() || typeof category !== 'string' || !category.trim()) {
        res.status(400).json({ error: 'Nombre, código y categoría son obligatorios.' });
        return;
      }
      const parsedPrice = Number(price);
      const parsedStock = Math.max(0, Math.floor(Number(stock) || 0));
      const parsedMin = Math.max(0, Math.floor(Number(minStock) || 0));
      const parsedMax = Math.max(0, Math.floor(Number(maxStock) || 100));

      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        res.status(400).json({ error: 'El precio debe ser mayor a 0.' });
        return;
      }

      const demand = computeDemand(parsedStock, parsedMin);
      const supplierStr = typeof supplier === 'string' && supplier.trim() ? supplier.trim() : 'Proveedor Local';
      const supabase = getSupabase();

      if (!supabase) {
        if (fallbackStore.products.some(p => p.code.toLowerCase() === code.trim().toLowerCase())) {
          res.status(409).json({ error: 'Ya existe un producto con ese código SKU.' });
          return;
        }
        const created: ProductRecord = {
          id: `p-${Date.now()}`,
          name: name.trim(),
          code: code.trim(),
          category: category.trim(),
          price: parsedPrice,
          stock: parsedStock,
          min_stock: parsedMin,
          max_stock: parsedMax,
          supplier: supplierStr,
          demand,
        };
        fallbackStore.products.unshift(created);
        res.status(201).json(mapProduct(created));
        return;
      }

      const { data, error } = await supabase
        .from('products')
        .insert({
          name: name.trim(),
          code: code.trim(),
          category: category.trim(),
          price: parsedPrice,
          stock: parsedStock,
          min_stock: parsedMin,
          max_stock: parsedMax,
          supplier: supplierStr,
          demand,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'Ya existe un producto con ese código SKU.' });
          return;
        }
        throw new Error(formatSupabaseError(error, 'Error al crear producto.'), { cause: error });
      }

      res.status(201).json(mapProduct(data as ProductRecord));
    } catch (err: any) {
      console.error('Create product error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo registrar el producto.' });
    }
  });

  app.put('/api/products/:id', requireAuth, requireRoles('Admin', 'Gerente'), async (req: Request, res: Response) => {
    try {
      const id = req.params.id;
      const { name, code, category, price, stock, minStock, maxStock, supplier } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || typeof code !== 'string' || !code.trim() || typeof category !== 'string' || !category.trim()) {
        res.status(400).json({ error: 'Nombre, código y categoría son obligatorios.' });
        return;
      }
      const parsedPrice = Number(price);
      const parsedStock = Math.max(0, Math.floor(Number(stock) || 0));
      const parsedMin = Math.max(0, Math.floor(Number(minStock) || 0));
      const parsedMax = Math.max(0, Math.floor(Number(maxStock) || 100));

      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        res.status(400).json({ error: 'El precio debe ser mayor a 0.' });
        return;
      }

      const demand = computeDemand(parsedStock, parsedMin);
      const supplierStr = typeof supplier === 'string' && supplier.trim() ? supplier.trim() : 'Proveedor Local';
      const supabase = getSupabase();

      if (!supabase) {
        const idx = fallbackStore.products.findIndex(p => p.id === id);
        if (idx === -1) {
          res.status(404).json({ error: 'Producto no encontrado.' });
          return;
        }
        fallbackStore.products[idx] = {
          ...fallbackStore.products[idx],
          name: name.trim(),
          code: code.trim(),
          category: category.trim(),
          price: parsedPrice,
          stock: parsedStock,
          min_stock: parsedMin,
          max_stock: parsedMax,
          supplier: supplierStr,
          demand,
        };
        res.json(mapProduct(fallbackStore.products[idx]));
        return;
      }

      const { data, error } = await supabase
        .from('products')
        .update({
          name: name.trim(),
          code: code.trim(),
          category: category.trim(),
          price: parsedPrice,
          stock: parsedStock,
          min_stock: parsedMin,
          max_stock: parsedMax,
          supplier: supplierStr,
          demand,
        })
        .eq('id', id)
        .select('*')
        .maybeSingle();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'Ya existe otro producto con ese código SKU.' });
          return;
        }
        throw new Error(formatSupabaseError(error, 'Error al actualizar producto.'), { cause: error });
      }
      if (!data) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }

      res.json(mapProduct(data as ProductRecord));
    } catch (err: any) {
      console.error('Update product error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo actualizar el producto.' });
    }
  });

  app.delete('/api/products/:id', requireAuth, requireRoles('Admin', 'Gerente'), async (req: Request, res: Response) => {
    try {
      const id = req.params.id;
      const supabase = getSupabase();
      if (!supabase) {
        fallbackStore.products = fallbackStore.products.filter(p => p.id !== id);
        res.json({ deleted: true });
        return;
      }

      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw new Error(formatSupabaseError(error, 'Error al eliminar producto.'), { cause: error });
      res.json({ deleted: true });
    } catch (err: any) {
      console.error('Delete product error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo eliminar el producto.' });
    }
  });

  // Customers CRUD
  app.post('/api/customers', requireAuth, async (req: Request, res: Response) => {
    try {
      const { name, cedula, phone, email, location } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || typeof cedula !== 'string' || !cedula.trim()) {
        res.status(400).json({ error: 'Nombre y Cédula/RUC son obligatorios.' });
        return;
      }

      const cleanName = name.trim();
      const cleanCedula = cedula.trim();
      const cleanPhone = typeof phone === 'string' && phone.trim() ? phone.trim() : '+507 6000-0000';
      const cleanEmail = typeof email === 'string' && email.trim()
        ? email.trim()
        : `${cleanName.toLowerCase().replace(/\s+/g, '')}@email.pa`;
      const cleanLocation = typeof location === 'string' && location.trim() ? location.trim() : 'Ciudad de Panamá';
      const supabase = getSupabase();

      if (!supabase) {
        if (fallbackStore.customers.some(c => c.cedula.toLowerCase() === cleanCedula.toLowerCase())) {
          res.status(409).json({ error: 'Ya existe un cliente registrado con esta Cédula/RUC.' });
          return;
        }
        const created: CustomerRecord = {
          id: `c-${Date.now()}`,
          name: cleanName,
          cedula: cleanCedula,
          phone: cleanPhone,
          email: cleanEmail,
          total_spent: 0,
          visits: 0,
          average_ticket: 0,
          status: 'Normal',
          location: cleanLocation,
        };
        fallbackStore.customers.unshift(created);
        res.status(201).json(mapCustomers([created], [], [], [])[0]);
        return;
      }

      const { data, error } = await supabase
        .from('customers')
        .insert({
          name: cleanName,
          cedula: cleanCedula,
          phone: cleanPhone,
          email: cleanEmail,
          total_spent: 0,
          visits: 0,
          average_ticket: 0,
          status: 'Normal',
          location: cleanLocation,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'Ya existe un cliente registrado con esta Cédula/RUC.' });
          return;
        }
        throw new Error(formatSupabaseError(error, 'Error al crear cliente.'), { cause: error });
      }

      res.status(201).json(mapCustomers([data as CustomerRecord], [], [], [])[0]);
    } catch (err: any) {
      console.error('Create customer error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo registrar el cliente.' });
    }
  });

  // POS Checkout / Transactions
  app.post('/api/transactions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { items, customerId, paymentMethod, cashReceived } = req.body ?? {};
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'El carrito está vacío.' });
        return;
      }
      if (paymentMethod !== 'Efectivo' && paymentMethod !== 'Yappy' && paymentMethod !== 'Tarjeta') {
        res.status(400).json({ error: 'Método de pago inválido.' });
        return;
      }

      const requestedItems: Array<{ productId: string; quantity: number }> = [];
      for (const rawItem of items) {
        if (!rawItem || typeof rawItem.productId !== 'string') {
          res.status(400).json({ error: 'Producto inválido en el carrito.' });
          return;
        }
        const qty = Math.floor(Number(rawItem.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({ error: 'Cantidad inválida en el carrito.' });
          return;
        }
        requestedItems.push({ productId: rawItem.productId, quantity: qty });
      }

      const now = new Date();
      const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      const hours = now.getHours();
      const hour12 = hours % 12 || 12;
      const formattedDate = `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]}, ${String(hour12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;

      const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
      const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
      const supabase = getSupabase();

      if (!supabase) {
        const config = fallbackStore.companyConfig;
        const productMap = new Map<string, ProductRecord>();
        for (const reqItem of requestedItems) {
          const prod = fallbackStore.products.find(p => p.id === reqItem.productId);
          if (!prod) {
            res.status(404).json({ error: 'Producto no encontrado en inventario.' });
            return;
          }
          if (prod.stock < reqItem.quantity) {
            res.status(400).json({ error: `Stock insuficiente para ${prod.name}.` });
            return;
          }
          productMap.set(prod.id, prod);
        }

        const subtotal = round2(requestedItems.reduce((sum, i) => sum + productMap.get(i.productId)!.price * i.quantity, 0));
        const tax = round2(subtotal * (config.itbms_rate / 100));
        const total = round2(subtotal + tax);

        const parsedCash = paymentMethod === 'Efectivo' ? round2(Number(cashReceived)) : null;
        if (paymentMethod === 'Efectivo' && (parsedCash === null || !Number.isFinite(parsedCash) || parsedCash < total)) {
          res.status(400).json({ error: `El efectivo recibido debe ser al menos $${total.toFixed(2)}.` });
          return;
        }
        const changeGiven = paymentMethod === 'Efectivo' ? round2(Math.max(0, parsedCash! - total)) : null;

        let seq = config.invoice_sequence;
        while (fallbackStore.transactions.some(t => t.id === `${config.invoice_prefix}${seq}`)) {
          seq += 1;
        }
        const orderNo = `${config.invoice_prefix}${seq}`;
        const customer = typeof customerId === 'string' && customerId
          ? fallbackStore.customers.find(c => c.id === customerId) || null
          : null;

        const customerName = customer ? customer.name : 'Consumidor Final';
        const customerInitials = customer
          ? customer.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
          : 'CF';

        for (const reqItem of requestedItems) {
          const prod = productMap.get(reqItem.productId)!;
          prod.stock = Math.max(0, prod.stock - reqItem.quantity);
          prod.demand = computeDemand(prod.stock, prod.min_stock);
        }

        const newTx: TransactionRecord = {
          id: orderNo,
          customer_id: customer ? customer.id : null,
          customer_name: customerName,
          customer_initials: customerInitials,
          customer_cedula: customer ? customer.cedula : 'PE-8-8888',
          date: formattedDate,
          amount: total,
          subtotal,
          tax,
          payment_method: paymentMethod,
          status: 'Completado',
          cash_received: parsedCash,
          change_given: changeGiven,
          seller_id: req.authUser!.uid,
          seller_role: req.authUser!.role,
        };
        fallbackStore.transactions.unshift(newTx);

        for (const reqItem of requestedItems) {
          const prod = productMap.get(reqItem.productId)!;
          fallbackStore.transactionItems.push({
            id: `ti-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            transaction_id: orderNo,
            product_id: prod.id,
            product_name: prod.name,
            product_code: prod.code,
            category: prod.category,
            quantity: reqItem.quantity,
            unit_price: prod.price,
            line_total: round2(prod.price * reqItem.quantity),
          });

          if (customer) {
            const existingFreq = fallbackStore.frequentItems.find(
              f => f.customer_id === customer.id && f.name === prod.name
            );
            if (existingFreq) {
              existingFreq.purchase_count += reqItem.quantity;
              existingFreq.is_top = existingFreq.purchase_count >= 5;
            } else {
              fallbackStore.frequentItems.push({
                id: `fi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                customer_id: customer.id,
                product_id: prod.id,
                name: prod.name,
                detail: prod.category,
                is_top: false,
                purchase_count: reqItem.quantity,
              });
            }
          }
        }

        if (customer) {
          customer.total_spent = round2(customer.total_spent + total);
          customer.visits += 1;
          customer.average_ticket = round2(customer.total_spent / customer.visits);
          if (customer.total_spent > 250) {
            customer.status = 'VIP';
          }
        }

        config.invoice_sequence = seq + 1;

        const updatedData = await fetchBootstrapData(req.authUser!.role);
        res.status(201).json({
          transaction: mapTransaction(newTx),
          ...updatedData,
        });
        return;
      }

      // Supabase persistence path
      let { data: configData, error: configErr } = await supabase
        .from('company_config')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (configErr) {
        throw new Error(formatSupabaseError(configErr, 'No se pudo leer la configuración de facturación.'), { cause: configErr });
      }
      if (!configData) {
        const { data: seededCfg, error: seedErr } = await supabase
          .from('company_config')
          .upsert(fallbackStore.companyConfig)
          .select('*')
          .single();
        if (seedErr || !seededCfg) {
          throw new Error(formatSupabaseError(seedErr, 'No se pudo inicializar la configuración de facturación.'), { cause: seedErr });
        }
        configData = seededCfg;
      }
      const config = configData as CompanyConfigRecord;

      const productIds = requestedItems.map(i => i.productId);
      const { data: prodRows, error: prodErr } = await supabase
        .from('products')
        .select('*')
        .in('id', productIds);
      if (prodErr) throw new Error(formatSupabaseError(prodErr, 'Error al verificar inventario.'), { cause: prodErr });

      const productMap = new Map<string, ProductRecord>();
      for (const p of (prodRows || []) as ProductRecord[]) {
        productMap.set(p.id, p);
      }

      for (const reqItem of requestedItems) {
        const prod = productMap.get(reqItem.productId);
        if (!prod) {
          res.status(404).json({ error: 'Uno de los productos ya no existe en el inventario.' });
          return;
        }
        if (prod.stock < reqItem.quantity) {
          res.status(400).json({ error: `Stock insuficiente para ${prod.name}.` });
          return;
        }
      }

      const subtotal = round2(requestedItems.reduce((sum, i) => sum + Number(productMap.get(i.productId)!.price) * i.quantity, 0));
      const tax = round2(subtotal * (Number(config.itbms_rate) / 100));
      const total = round2(subtotal + tax);

      const parsedCash = paymentMethod === 'Efectivo' ? round2(Number(cashReceived)) : null;
      if (paymentMethod === 'Efectivo' && (parsedCash === null || !Number.isFinite(parsedCash) || parsedCash < total)) {
        res.status(400).json({ error: `El efectivo recibido debe ser al menos $${total.toFixed(2)}.` });
        return;
      }
      const changeGiven = paymentMethod === 'Efectivo' ? round2(Math.max(0, parsedCash! - total)) : null;

      let customer: CustomerRecord | null = null;
      if (typeof customerId === 'string' && customerId && isUuid(customerId)) {
        const { data: custData, error: custErr } = await supabase
          .from('customers')
          .select('*')
          .eq('id', customerId)
          .maybeSingle();
        if (custErr) throw new Error(formatSupabaseError(custErr, 'Error al consultar cliente.'), { cause: custErr });
        customer = custData as CustomerRecord | null;
      }

      let seq = Number(config.invoice_sequence) || 1;
      let orderNo = `${config.invoice_prefix}${seq}`;
      const { data: existingTxIds } = await supabase
        .from('transactions')
        .select('id')
        .like('id', `${config.invoice_prefix}%`);
      const usedIds = new Set((existingTxIds || []).map((r: any) => String(r.id)));
      while (usedIds.has(orderNo)) {
        seq += 1;
        orderNo = `${config.invoice_prefix}${seq}`;
      }

      const customerName = customer ? customer.name : 'Consumidor Final';
      const customerInitials = customer
        ? customer.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
        : 'CF';

      const { data: insertedTx, error: txErr } = await supabase
        .from('transactions')
        .insert({
          id: orderNo,
          customer_id: customer ? customer.id : null,
          customer_name: customerName,
          customer_initials: customerInitials,
          customer_cedula: customer ? customer.cedula : 'PE-8-8888',
          date: formattedDate,
          amount: total,
          subtotal,
          tax,
          payment_method: paymentMethod,
          status: 'Completado',
          cash_received: parsedCash,
          change_given: changeGiven,
          seller_id: isUuid(req.authUser!.uid) ? req.authUser!.uid : null,
          seller_role: req.authUser!.role,
        })
        .select('*')
        .single();
      if (txErr) throw new Error(formatSupabaseError(txErr, 'Error al registrar la factura.'), { cause: txErr });

      const itemInserts = requestedItems.map(reqItem => {
        const prod = productMap.get(reqItem.productId)!;
        return {
          transaction_id: orderNo,
          product_id: prod.id,
          product_name: prod.name,
          product_code: prod.code,
          category: prod.category,
          quantity: reqItem.quantity,
          unit_price: Number(prod.price),
          line_total: round2(Number(prod.price) * reqItem.quantity),
        };
      });
      const { error: itemsErr } = await supabase.from('transaction_items').insert(itemInserts);
      if (itemsErr) throw new Error(formatSupabaseError(itemsErr, 'Error al registrar el detalle de factura.'), { cause: itemsErr });

      for (const reqItem of requestedItems) {
        const prod = productMap.get(reqItem.productId)!;
        const nextStock = Math.max(0, prod.stock - reqItem.quantity);
        const nextDemand = computeDemand(nextStock, prod.min_stock);
        const { error: updProdErr } = await supabase
          .from('products')
          .update({ stock: nextStock, demand: nextDemand })
          .eq('id', prod.id);
        if (updProdErr) throw new Error(formatSupabaseError(updProdErr, 'Error al actualizar inventario.'), { cause: updProdErr });

        if (customer) {
          const { data: existingFreq } = await supabase
            .from('customer_frequent_items')
            .select('*')
            .eq('customer_id', customer.id)
            .eq('name', prod.name)
            .maybeSingle();

          if (existingFreq) {
            const nextCount = Number(existingFreq.purchase_count) + reqItem.quantity;
            await supabase
              .from('customer_frequent_items')
              .update({ purchase_count: nextCount, is_top: nextCount >= 5 })
              .eq('id', existingFreq.id);
          } else {
            await supabase
              .from('customer_frequent_items')
              .insert({
                customer_id: customer.id,
                product_id: prod.id,
                name: prod.name,
                detail: prod.category,
                is_top: false,
                purchase_count: reqItem.quantity,
              });
          }
        }
      }

      if (customer) {
        const newTotal = round2(Number(customer.total_spent) + total);
        const newVisits = Number(customer.visits) + 1;
        const newAvg = round2(newTotal / newVisits);
        const nextStatus = newTotal > 250 ? 'VIP' : customer.status;
        await supabase
          .from('customers')
          .update({
            total_spent: newTotal,
            visits: newVisits,
            average_ticket: newAvg,
            status: nextStatus,
          })
          .eq('id', customer.id);
      }

      await supabase
        .from('company_config')
        .update({ invoice_sequence: seq + 1 })
        .eq('id', 1);

      const updatedData = await fetchBootstrapData(req.authUser!.role);
      res.status(201).json({
        transaction: mapTransaction(insertedTx as TransactionRecord),
        ...updatedData,
      });
    } catch (err: any) {
      console.error('Transaction error:', err?.message || err);
      res.status(500).json({ error: err?.message || 'No se pudo procesar la venta.' });
    }
  });

  // Company Config
  app.put('/api/company', requireAuth, requireRoles('Admin', 'Gerente'), async (req: Request, res: Response) => {
    try {
      const {
        name,
        ruc,
        phone,
        email,
        address,
        itbmsRate,
        invoicePrefix,
        invoiceSequence,
        paymentMethods,
      } = req.body ?? {};

      if (typeof name !== 'string' || !name.trim() || typeof ruc !== 'string' || !ruc.trim()) {
        res.status(400).json({ error: 'Nombre de empresa y RUC son obligatorios.' });
        return;
      }

      const parsedRate = Number(itbmsRate);
      const parsedSeq = Math.max(1, Math.floor(Number(invoiceSequence) || 1));
      if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
        res.status(400).json({ error: 'La tasa de ITBMS es inválida.' });
        return;
      }

      const yappyEnabled = paymentMethods?.yappy !== undefined ? Boolean(paymentMethods.yappy) : true;
      const efectivoEnabled = paymentMethods?.efectivo !== undefined ? Boolean(paymentMethods.efectivo) : true;
      const tarjetaEnabled = paymentMethods?.tarjeta !== undefined ? Boolean(paymentMethods.tarjeta) : true;
      const supabase = getSupabase();

      if (!supabase) {
        fallbackStore.companyConfig = {
          ...fallbackStore.companyConfig,
          name: name.trim(),
          ruc: ruc.trim(),
          phone: typeof phone === 'string' ? phone.trim() : fallbackStore.companyConfig.phone,
          email: typeof email === 'string' ? email.trim() : fallbackStore.companyConfig.email,
          address: typeof address === 'string' ? address.trim() : fallbackStore.companyConfig.address,
          itbms_rate: parsedRate,
          invoice_prefix: typeof invoicePrefix === 'string' && invoicePrefix.trim() ? invoicePrefix.trim() : 'INV-88',
          invoice_sequence: parsedSeq,
          payment_yappy_enabled: yappyEnabled,
          payment_efectivo_enabled: efectivoEnabled,
          payment_tarjeta_enabled: tarjetaEnabled,
        };
        res.json(mapCompanyConfig(fallbackStore.companyConfig));
        return;
      }

      const { data, error } = await supabase
        .from('company_config')
        .upsert({
          id: 1,
          name: name.trim(),
          ruc: ruc.trim(),
          phone: typeof phone === 'string' ? phone.trim() : '',
          email: typeof email === 'string' ? email.trim() : '',
          address: typeof address === 'string' ? address.trim() : '',
          itbms_rate: parsedRate,
          invoice_prefix: typeof invoicePrefix === 'string' && invoicePrefix.trim() ? invoicePrefix.trim() : 'INV-88',
          invoice_sequence: parsedSeq,
          payment_yappy_enabled: yappyEnabled,
          payment_efectivo_enabled: efectivoEnabled,
          payment_tarjeta_enabled: tarjetaEnabled,
        })
        .select('*')
        .single();

      if (error) throw new Error(formatSupabaseError(error, 'Error al guardar configuración.'), { cause: error });
      res.json(mapCompanyConfig(data as CompanyConfigRecord));
    } catch (err: any) {
      console.error('Update company config error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo actualizar la configuración de la empresa.' });
    }
  });

  // Users & Roles Management (Admin only)
  app.post('/api/users', requireAuth, requireRoles('Admin'), async (req: Request, res: Response) => {
    try {
      const { username, name, role, password } = req.body ?? {};
      if (typeof username !== 'string' || !username.trim() || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Usuario y nombre completo son obligatorios.' });
        return;
      }
      if (role !== 'Admin' && role !== 'Gerente' && role !== 'Vendedor') {
        res.status(400).json({ error: 'Rol inválido.' });
        return;
      }

      const cleanUsername = username.trim().toLowerCase();
      const cleanName = name.trim();
      const rawPassword = typeof password === 'string' && password.trim().length >= 4
        ? password.trim()
        : `${cleanUsername}123`;
      const passwordHash = hashPassword(rawPassword);
      const supabase = getSupabase();

      if (!supabase) {
        if (fallbackStore.users.some(u => u.username.toLowerCase() === cleanUsername)) {
          res.status(409).json({ error: 'Ese nombre de usuario ya existe.' });
          return;
        }
        const created: UserRecord = {
          id: `u-${Date.now()}`,
          username: cleanUsername,
          name: cleanName,
          role,
          password_hash: passwordHash,
          active: true,
        };
        fallbackStore.users.push(created);
        res.status(201).json(mapUser(created));
        return;
      }

      const { data, error } = await supabase
        .from('users')
        .insert({
          username: cleanUsername,
          name: cleanName,
          role,
          password_hash: passwordHash,
          active: true,
        })
        .select('id, username, name, role, active')
        .single();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'Ese nombre de usuario ya existe.' });
          return;
        }
        throw new Error(formatSupabaseError(error, 'Error al crear usuario.'), { cause: error });
      }

      res.status(201).json(mapUser(data as UserRecord));
    } catch (err: any) {
      console.error('Create user error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo crear el colaborador.' });
    }
  });

  app.patch('/api/users/:id/role', requireAuth, requireRoles('Admin'), async (req: Request, res: Response) => {
    try {
      const id = req.params.id;
      const { role } = req.body ?? {};
      if (role !== 'Admin' && role !== 'Gerente' && role !== 'Vendedor') {
        res.status(400).json({ error: 'Rol inválido.' });
        return;
      }
      const supabase = getSupabase();

      if (!supabase) {
        const user = fallbackStore.users.find(u => u.id === id);
        if (!user) {
          res.status(404).json({ error: 'Usuario no encontrado.' });
          return;
        }
        user.role = role;
        res.json(mapUser(user));
        return;
      }

      const { data, error } = await supabase
        .from('users')
        .update({ role })
        .eq('id', id)
        .select('id, username, name, role, active')
        .maybeSingle();

      if (error) throw new Error(formatSupabaseError(error, 'Error al actualizar rol.'), { cause: error });
      if (!data) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      res.json(mapUser(data as UserRecord));
    } catch (err: any) {
      console.error('Update user role error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo actualizar el rol.' });
    }
  });

  app.patch('/api/users/:id/status', requireAuth, requireRoles('Admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = req.params.id;
      if (id === req.authUser!.uid) {
        res.status(400).json({ error: 'No puedes desactivar tu propio usuario.' });
        return;
      }
      const supabase = getSupabase();

      if (!supabase) {
        const user = fallbackStore.users.find(u => u.id === id);
        if (!user) {
          res.status(404).json({ error: 'Usuario no encontrado.' });
          return;
        }
        user.active = !user.active;
        res.json(mapUser(user));
        return;
      }

      const existing = await getUserById(id);
      if (!existing) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }

      const { data, error } = await supabase
        .from('users')
        .update({ active: !existing.active })
        .eq('id', id)
        .select('id, username, name, role, active')
        .single();

      if (error) throw new Error(formatSupabaseError(error, 'Error al cambiar estado de usuario.'), { cause: error });
      res.json(mapUser(data as UserRecord));
    } catch (err: any) {
      console.error('Toggle user status error:', err);
      res.status(500).json({ error: err?.message || 'No se pudo cambiar el estado del usuario.' });
    }
  });

  return app;
}
