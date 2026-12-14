'use strict';
// Catálogo inicial de planes. El superadmin puede editarlos o crear otros desde el panel.
const FEATURES = {
  pos: 'Mesas, pedidos y comandas',
  kitchen: 'Tablero de cocina',
  cashier: 'Caja con turnos y comprobantes',
  takeaway: 'Pedidos para llevar',
  branding_basic: 'Marca: nombre, logo y colores',
  reports: 'Reportes por rango de fechas',
  branding_advanced: 'Marca avanzada: portada, tipografía y mensajes',
  public_menu: 'Carta digital pública con tu marca',
  custom_payment_methods: 'Métodos de pago propios',
  audit_log: 'Auditoría de movimientos',
  priority_support: 'Soporte prioritario',
};
const DEFAULT_PLANS = [
  { code: 'BASICO', name: 'Básico', description: 'Pedidos y Cocina para una sede.', price_monthly: 79, max_tables: 12, max_staff: 5, max_dishes: 60, max_branches: 1, features: ['pos', 'kitchen', 'takeaway', 'branding_basic'], sort_order: 1, highlight: false },
  { code: 'PRO', name: 'Profesional', description: 'Caja, Insumos y reportes mensuales para hasta 3 sedes.', price_monthly: 159, max_tables: 30, max_staff: null, max_dishes: 250, max_branches: 3, features: ['pos', 'kitchen', 'cashier', 'inventory', 'takeaway', 'reports', 'branding_basic', 'public_menu', 'custom_payment_methods'], sort_order: 2, highlight: true },
  { code: 'PREMIUM', name: 'Premium', description: 'Sedes ilimitadas y reportes avanzados con soporte prioritario.', price_monthly: 299, max_tables: null, max_staff: null, max_dishes: null, max_branches: null, features: ['pos', 'kitchen', 'cashier', 'inventory', 'takeaway', 'reports', 'advanced_reports', 'branding_basic', 'branding_advanced', 'public_menu', 'custom_payment_methods', 'audit_log', 'priority_support'], sort_order: 3, highlight: false },
];
const entitlementsOf = (plan, tenant) => ({
  tenantId: tenant.id, status: tenant.status, plan: { code: plan.code, name: plan.name },
  limits: { maxTables: plan.max_tables, maxStaff: plan.max_staff, maxDishes: plan.max_dishes, maxBranches: plan.max_branches ?? null },
  features: plan.features,
});
// Compara el uso actual con los límites de un plan (para bloquear downgrades que no caben).
const exceedances = (plan, usage) => {
  const out = [];
  if (plan.max_tables != null && usage.tables > plan.max_tables) out.push(`mesas (${usage.tables} de ${plan.max_tables})`);
  if (plan.max_staff != null && usage.staffActive > plan.max_staff) out.push(`personal activo (${usage.staffActive} de ${plan.max_staff})`);
  if (plan.max_dishes != null && usage.dishes > plan.max_dishes) out.push(`platillos (${usage.dishes} de ${plan.max_dishes})`);
  if (plan.max_branches != null && (usage.branches || 0) > plan.max_branches) out.push(`sedes (${usage.branches} de ${plan.max_branches})`);
  return out;
};
module.exports = { FEATURES, DEFAULT_PLANS, entitlementsOf, exceedances };
