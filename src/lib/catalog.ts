/**
 * Shared catalogue used by the seeder and the live simulator.
 */
export const PLANS = [
  { id: 'plan_starter', name: 'Starter', monthlyPrice: 29, annualPrice: 290, weight: 0.34 },
  { id: 'plan_growth', name: 'Growth', monthlyPrice: 79, annualPrice: 790, weight: 0.34 },
  { id: 'plan_pro', name: 'Pro', monthlyPrice: 199, annualPrice: 1990, weight: 0.21 },
  { id: 'plan_enterprise', name: 'Enterprise', monthlyPrice: 499, annualPrice: 4990, weight: 0.11 },
] as const

export type PlanDef = (typeof PLANS)[number]

export const FIRST_NAMES = [
  'Ava', 'Liam', 'Noah', 'Emma', 'Olivia', 'Mason', 'Sophia', 'Lucas', 'Isabella', 'Ethan',
  'Mia', 'Logan', 'Amelia', 'James', 'Harper', 'Benjamin', 'Evelyn', 'Henry', 'Abigail', 'Sebastian',
  'Ella', 'Jack', 'Scarlett', 'Owen', 'Grace', 'Daniel', 'Chloe', 'Matthew', 'Zoe', 'Wyatt',
  'Lily', 'Carter', 'Aria', 'Julian', 'Nora', 'Luke', 'Hannah', 'Gabriel', 'Layla', 'Isaac',
  'Sofia', 'Levi', 'Camila', 'Nathan', 'Eleanor', 'Caleb', 'Elizabeth', 'Ryan', 'Victoria', 'Adrian',
  'Maya', 'Miles', 'Penelope', 'Eli', 'Stella', 'Nolan', 'Hazel', 'Cole', 'Luna', 'Hunter',
  'Nadia', 'Omar', 'Yusuf', 'Salma', 'Karim', 'Lina', 'Tariq', 'Dina', 'Fadi', 'Rania',
]

export const LAST_NAMES = [
  'Anderson', 'Bennett', 'Brooks', 'Carter', 'Castillo', 'Chen', 'Clark', 'Collins', 'Diaz', 'Evans',
  'Foster', 'Garcia', 'Green', 'Gutierrez', 'Hall', 'Harris', 'Hill', 'Howard', 'Hughes', 'Kim',
  'Lee', 'Lewis', 'Martin', 'Mendoza', 'Mitchell', 'Moore', 'Morales', 'Murphy', 'Nelson', 'Nguyen',
  'Ortiz', 'Parker', 'Patel', 'Perez', 'Peterson', 'Ramirez', 'Reed', 'Rivera', 'Roberts', 'Robinson',
  'Rodriguez', 'Rogers', 'Ross', 'Sanders', 'Scott', 'Simmons', 'Smith', 'Stewart', 'Taylor', 'Thomas',
  'Thompson', 'Torres', 'Turner', 'Walker', 'Ward', 'Watson', 'White', 'Williams', 'Wilson', 'Wood',
  'Haddad', 'Khalil', 'Mansour', 'Nasser', 'Saleh', 'Farouk', 'Amin', 'Zaher', 'Bakr', 'Sultan',
]

export const COMPANIES = [
  'Northwind', 'Acme', 'Lumen', 'Vertex', 'Harbor', 'Cobalt', 'Meridian', 'Summit', 'Atlas', 'Beacon',
  'Cinder', 'Drift', 'Echo', 'Fathom', 'Granite', 'Helix', 'Ion', 'Juniper', 'Kite', 'Lantern',
  'Marble', 'Nova', 'Opal', 'Pilot', 'Quartz', 'Ridge', 'Slate', 'Tidal', 'Umbra', 'Vantage',
  'Willow', 'Zephyr', 'Alder', 'Birch', 'Cedar', 'Dover', 'Ember', 'Flint', 'Grove', 'Hollis',
  'Indigo', 'Jetstream', 'Keystone', 'Lakeshore', 'Mesa', 'Northgate', 'Onyx', 'Prism', 'Riverside', 'Sterling',
]

export const COMPANY_SUFFIX = [
  'Labs', 'Systems', 'Software', 'Analytics', 'Health', 'Logistics', 'Media', 'Finance', 'Robotics', 'Commerce',
]

export const INDUSTRIES = [
  'SaaS', 'Fintech', 'Healthcare', 'E-commerce', 'Logistics', 'EdTech', 'Media', 'Manufacturing',
]

export const CANCEL_REASONS = [
  'Price too high for current usage',
  'Missing key features',
  'Low team adoption',
  'Switched to a competitor',
  'Budget cuts',
  'Poor onboarding experience',
]
