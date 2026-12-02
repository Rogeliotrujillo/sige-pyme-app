import { CompanyConfig, Customer, Product, Transaction, UserRole } from '../types';

// Keep auth token exclusively in JS memory (never in localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function clearAuthToken() {
  authToken = null;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const rawText = await response.text();
  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(data?.error || `Error al comunicarse con el servidor (HTTP ${response.status}).`);
  }
  if (data === null) {
    throw new Error('El servidor no devolvió una respuesta JSON válida.');
  }
  return data as T;
}

export interface BootstrapPayload {
  companyConfig: CompanyConfig;
  products: Product[];
  customers: Customer[];
  transactions: Transaction[];
  users: UserRole[];
}

export async function login(username: string, password: string): Promise<{ token: string; user: UserRole }> {
  const result = await apiRequest<{ token: string; user: UserRole }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  setAuthToken(result.token);
  return result;
}

export async function register(name: string, username: string, password: string): Promise<{ token: string; user: UserRole }> {
  const result = await apiRequest<{ token: string; user: UserRole }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, username, password }),
  });
  setAuthToken(result.token);
  return result;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  return apiRequest<BootstrapPayload>('/api/bootstrap');
}

export async function createProduct(product: Omit<Product, 'id' | 'demand'>): Promise<Product> {
  return apiRequest<Product>('/api/products', {
    method: 'POST',
    body: JSON.stringify(product),
  });
}

export async function updateProduct(product: Product): Promise<Product> {
  return apiRequest<Product>(`/api/products/${encodeURIComponent(product.id)}`, {
    method: 'PUT',
    body: JSON.stringify(product),
  });
}

export async function deleteProduct(id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createCustomer(customer: {
  name: string;
  cedula: string;
  phone: string;
  email: string;
  location: string;
}): Promise<Customer> {
  return apiRequest<Customer>('/api/customers', {
    method: 'POST',
    body: JSON.stringify(customer),
  });
}

export interface CheckoutPayload {
  items: Array<{ productId: string; quantity: number }>;
  customerId?: string | null;
  paymentMethod: 'Efectivo' | 'Yappy' | 'Tarjeta';
  cashReceived?: number | null;
}

export interface CheckoutResponse extends BootstrapPayload {
  transaction: Transaction;
}

export async function processCheckout(payload: CheckoutPayload): Promise<CheckoutResponse> {
  return apiRequest<CheckoutResponse>('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCompanyConfig(config: CompanyConfig): Promise<CompanyConfig> {
  return apiRequest<CompanyConfig>('/api/company', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export async function createUser(user: Omit<UserRole, 'id' | 'active'> & { password?: string }): Promise<UserRole> {
  return apiRequest<UserRole>('/api/users', {
    method: 'POST',
    body: JSON.stringify(user),
  });
}

export async function updateUserRole(id: string, role: 'Admin' | 'Gerente' | 'Vendedor'): Promise<UserRole> {
  return apiRequest<UserRole>(`/api/users/${encodeURIComponent(id)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export async function toggleUserStatus(id: string): Promise<UserRole> {
  return apiRequest<UserRole>(`/api/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
  });
}
