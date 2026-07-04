import express from 'express';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'garagepro-jwt-secret-2026';

app.use(express.json());

// ── Database setup ─────────────────────────────────────────────────────────
const db = new Database('./garagepro.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('workshop','owner')),
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS workshop_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    garage_name TEXT DEFAULT 'City Garage Mumbai',
    gstin TEXT DEFAULT '27AAAAA111AA1Z1',
    address TEXT DEFAULT '429 Link Road, Andheri W, Mumbai',
    employee_role TEXT DEFAULT 'Workshop Owner',
    is_owner_role INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS owner_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    vehicle_make_model TEXT DEFAULT '',
    vehicle_reg_no TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS job_cards (
    id TEXT PRIMARY KEY,
    reg_number TEXT NOT NULL,
    make_model TEXT NOT NULL,
    phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    description TEXT DEFAULT '',
    total_estimate REAL DEFAULT 0,
    status TEXT DEFAULT 'IN SERVICE',
    eta TEXT DEFAULT '4.5 Hrs',
    progress_percent INTEGER DEFAULT 10,
    image_url TEXT,
    check_in_date TEXT,
    workshop_id INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS job_card_services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_card_id TEXT REFERENCES job_cards(id) ON DELETE CASCADE,
    service_name TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    sku TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT DEFAULT '',
    stock INTEGER DEFAULT 0,
    unit TEXT DEFAULT 'Units',
    price REAL DEFAULT 0,
    gst_rate REAL DEFAULT 18,
    hsn_code TEXT DEFAULT '',
    status TEXT DEFAULT 'IN STOCK',
    workshop_id INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    vehicle_name TEXT DEFAULT '',
    reg_number TEXT DEFAULT '',
    odometer TEXT DEFAULT '0',
    parts_subtotal REAL DEFAULT 0,
    labor_subtotal REAL DEFAULT 0,
    cgst REAL DEFAULT 0,
    sgst REAL DEFAULT 0,
    gst REAL DEFAULT 0,
    total REAL DEFAULT 0,
    status TEXT DEFAULT 'PENDING',
    job_card_id TEXT,
    workshop_id INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS invoice_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id TEXT REFERENCES invoices(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'Service',
    qty INTEGER DEFAULT 1,
    unit_price REAL DEFAULT 0,
    gst_rate REAL DEFAULT 18,
    gst_amount REAL DEFAULT 0,
    total REAL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    vehicle_name TEXT DEFAULT '',
    reg_number TEXT DEFAULT '',
    date TEXT DEFAULT '',
    time TEXT DEFAULT '',
    service_type TEXT DEFAULT '',
    status TEXT DEFAULT 'CONFIRMED',
    notes TEXT DEFAULT '',
    workshop_id INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender TEXT CHECK(sender IN ('user','mechanic')),
    text TEXT NOT NULL,
    timestamp TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    workshop_id INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

// ── Inventory catalogue (Indian automotive parts — sourced from trade data) ─
function seedInventory(workshopId: number) {
  const ins = db.prepare('INSERT OR IGNORE INTO inventory_items (sku,name,category,stock,unit,price,gst_rate,hsn_code,status,workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const items = [
    // ── ENGINE ─────────────────────────────────────────────────────────────
    { sku:'ENG-OIL-001', name:'Engine Oil 5W-30 Mineral (4L)',        cat:'Engine',        stock:28, unit:'Cans',   price:780,  gst:18, hsn:'2710' },
    { sku:'ENG-OIL-002', name:'Engine Oil 5W-40 Synthetic (4L)',      cat:'Engine',        stock:14, unit:'Cans',   price:1380, gst:18, hsn:'2710' },
    { sku:'ENG-OIL-003', name:'Engine Oil 10W-30 Semi-Synthetic (4L)',cat:'Engine',        stock:20, unit:'Cans',   price:950,  gst:18, hsn:'2710' },
    { sku:'ENG-OIL-004', name:'Engine Oil 0W-20 Full Synthetic (4L)', cat:'Engine',        stock:6,  unit:'Cans',   price:2100, gst:18, hsn:'2710' },
    { sku:'ENG-FLT-005', name:'Oil Filter — Maruti Swift/Baleno',     cat:'Engine',        stock:22, unit:'Units',  price:150,  gst:28, hsn:'8421' },
    { sku:'ENG-FLT-006', name:'Oil Filter — Hyundai i20/Verna/Creta', cat:'Engine',        stock:18, unit:'Units',  price:180,  gst:28, hsn:'8421' },
    { sku:'ENG-FLT-007', name:'Oil Filter — Honda City/Amaze/Jazz',   cat:'Engine',        stock:15, unit:'Units',  price:165,  gst:28, hsn:'8421' },
    { sku:'ENG-FLT-008', name:'Air Filter — Maruti Suzuki (Panel)',   cat:'Engine',        stock:16, unit:'Units',  price:280,  gst:18, hsn:'8421' },
    { sku:'ENG-FLT-009', name:'Air Filter — Hyundai i20/Creta',       cat:'Engine',        stock:12, unit:'Units',  price:350,  gst:18, hsn:'8421' },
    { sku:'ENG-FLT-010', name:'Air Filter — Performance (K&N Style)', cat:'Engine',        stock:4,  unit:'Units',  price:1150, gst:18, hsn:'8421' },
    { sku:'ENG-FLT-011', name:'Fuel Filter (In-line Universal)',       cat:'Engine',        stock:10, unit:'Units',  price:280,  gst:28, hsn:'8421' },
    { sku:'ENG-BLT-012', name:'Timing Belt Kit (Maruti 1.2 K12)',     cat:'Engine',        stock:5,  unit:'Kits',   price:2800, gst:18, hsn:'4010' },
    { sku:'ENG-BLT-013', name:'Serpentine/Aux Belt (Universal)',       cat:'Engine',        stock:8,  unit:'Units',  price:850,  gst:18, hsn:'4010' },
    { sku:'ENG-GSK-014', name:'Head Gasket Set (Maruti 1.2L)',        cat:'Engine',        stock:3,  unit:'Sets',   price:3500, gst:18, hsn:'8484' },
    { sku:'ENG-GSK-015', name:'Valve Cover Gasket (Universal)',        cat:'Engine',        stock:9,  unit:'Units',  price:450,  gst:18, hsn:'8484' },
    { sku:'ENG-CLT-016', name:'Engine Coolant — Concentrate (1L)',     cat:'Engine',        stock:18, unit:'Ltrs',   price:650,  gst:18, hsn:'3820' },
    { sku:'ENG-CLT-017', name:'Engine Coolant — Ready Mix (5L)',       cat:'Engine',        stock:10, unit:'Cans',   price:880,  gst:18, hsn:'3820' },
    { sku:'ENG-THM-018', name:'Thermostat (Universal 82°C)',           cat:'Engine',        stock:7,  unit:'Units',  price:380,  gst:28, hsn:'8481' },
    { sku:'ENG-WPP-019', name:'Water Pump (Maruti Suzuki / Hyundai)', cat:'Engine',        stock:4,  unit:'Units',  price:1200, gst:28, hsn:'8413' },
    { sku:'ENG-PRS-020', name:'Piston Ring Set (1.2L Petrol)',        cat:'Engine',        stock:2,  unit:'Sets',   price:1850, gst:18, hsn:'8409' },

    // ── BRAKES ─────────────────────────────────────────────────────────────
    { sku:'BRK-PAD-021', name:'Brake Pads Front — Maruti Swift/Dzire',cat:'Brakes',        stock:20, unit:'Sets',   price:850,  gst:28, hsn:'8708' },
    { sku:'BRK-PAD-022', name:'Brake Pads Front — Hyundai i20/Elite', cat:'Brakes',        stock:14, unit:'Sets',   price:1100, gst:28, hsn:'8708' },
    { sku:'BRK-PAD-023', name:'Brake Pads Front — Honda City/Amaze',  cat:'Brakes',        stock:11, unit:'Sets',   price:950,  gst:28, hsn:'8708' },
    { sku:'BRK-PAD-024', name:'Brake Pads Front — Mahindra XUV/Thar', cat:'Brakes',        stock:8,  unit:'Sets',   price:1350, gst:28, hsn:'8708' },
    { sku:'BRK-PAD-025', name:'Brake Pads Rear — Universal Ceramic',  cat:'Brakes',        stock:16, unit:'Sets',   price:750,  gst:28, hsn:'8708' },
    { sku:'BRK-DSC-026', name:'Brake Disc Front (Ventilated) — i20',  cat:'Brakes',        stock:5,  unit:'Pairs',  price:1800, gst:28, hsn:'8708' },
    { sku:'BRK-DSC-027', name:'Brake Disc Rear — Maruti Swift',       cat:'Brakes',        stock:6,  unit:'Pairs',  price:1500, gst:28, hsn:'8708' },
    { sku:'BRK-DRM-028', name:'Brake Drum Rear (Universal)',           cat:'Brakes',        stock:9,  unit:'Pairs',  price:950,  gst:28, hsn:'8708' },
    { sku:'BRK-FLD-029', name:'Brake Fluid DOT3 (500ml)',              cat:'Brakes',        stock:22, unit:'Bottles',price:180,  gst:18, hsn:'3819' },
    { sku:'BRK-FLD-030', name:'Brake Fluid DOT4 Premium (500ml)',      cat:'Brakes',        stock:18, unit:'Bottles',price:220,  gst:18, hsn:'3819' },
    { sku:'BRK-CAL-031', name:'Brake Caliper Front — Remanufactured',  cat:'Brakes',        stock:3,  unit:'Units',  price:2800, gst:28, hsn:'8708' },
    { sku:'BRK-MST-032', name:'Brake Master Cylinder (Universal)',     cat:'Brakes',        stock:2,  unit:'Units',  price:2200, gst:28, hsn:'8708' },
    { sku:'BRK-ABS-033', name:'ABS Wheel Speed Sensor (Front)',        cat:'Brakes',        stock:4,  unit:'Units',  price:1400, gst:18, hsn:'8543' },

    // ── ELECTRICAL ──────────────────────────────────────────────────────────
    { sku:'ELC-SPK-034', name:'Spark Plug Standard (NGK BPR6ES)',      cat:'Electrical',    stock:40, unit:'Units',  price:120,  gst:28, hsn:'8511' },
    { sku:'ELC-SPK-035', name:'Spark Plug Iridium IX (NGK)',           cat:'Electrical',    stock:24, unit:'Units',  price:480,  gst:28, hsn:'8511' },
    { sku:'ELC-SPK-036', name:'Spark Plug Platinum (Bosch)',           cat:'Electrical',    stock:0,  unit:'Units',  price:380,  gst:28, hsn:'8511' },
    { sku:'ELC-BAT-037', name:'Car Battery 35Ah — Hatchback',          cat:'Electrical',    stock:8,  unit:'Units',  price:3200, gst:28, hsn:'8507' },
    { sku:'ELC-BAT-038', name:'Car Battery 44Ah — Sedan',              cat:'Electrical',    stock:5,  unit:'Units',  price:4100, gst:28, hsn:'8507' },
    { sku:'ELC-BAT-039', name:'Car Battery 65Ah — SUV/MUV',            cat:'Electrical',    stock:4,  unit:'Units',  price:6500, gst:28, hsn:'8507' },
    { sku:'ELC-ALT-040', name:'Alternator (Remanufactured 55A)',        cat:'Electrical',    stock:2,  unit:'Units',  price:3800, gst:18, hsn:'8511' },
    { sku:'ELC-STM-041', name:'Starter Motor (Remanufactured)',        cat:'Electrical',    stock:3,  unit:'Units',  price:3200, gst:18, hsn:'8511' },
    { sku:'ELC-BLB-042', name:'Headlight Bulb H4 55W (Pair)',          cat:'Electrical',    stock:30, unit:'Pairs',  price:280,  gst:12, hsn:'8539' },
    { sku:'ELC-BLB-043', name:'LED Headlight Conversion H4 (Pair)',    cat:'Electrical',    stock:10, unit:'Pairs',  price:1800, gst:12, hsn:'8539' },
    { sku:'ELC-BLB-044', name:'Fog Light Bulb H11 (Pair)',             cat:'Electrical',    stock:20, unit:'Pairs',  price:180,  gst:12, hsn:'8539' },
    { sku:'ELC-WPM-045', name:'Wiper Motor (12V Universal)',            cat:'Electrical',    stock:3,  unit:'Units',  price:1500, gst:18, hsn:'8512' },

    // ── SUSPENSION ──────────────────────────────────────────────────────────
    { sku:'SUS-SHA-046', name:'Shock Absorber Front Pair — Swift',     cat:'Suspension',    stock:4,  unit:'Pairs',  price:3200, gst:28, hsn:'8708' },
    { sku:'SUS-SHA-047', name:'Shock Absorber Rear Pair — Swift',      cat:'Suspension',    stock:6,  unit:'Pairs',  price:2800, gst:28, hsn:'8708' },
    { sku:'SUS-STR-048', name:'Strut Assembly Front — Hyundai Verna',  cat:'Suspension',    stock:2,  unit:'Units',  price:4500, gst:28, hsn:'8708' },
    { sku:'SUS-BJT-049', name:'Ball Joint Front (Pair)',                cat:'Suspension',    stock:10, unit:'Pairs',  price:650,  gst:28, hsn:'8708' },
    { sku:'SUS-TRE-050', name:'Tie Rod End Outer (Pair)',               cat:'Suspension',    stock:8,  unit:'Pairs',  price:800,  gst:28, hsn:'8708' },
    { sku:'SUS-CVA-051', name:'CV Axle / Drive Shaft (Front Left)',    cat:'Suspension',    stock:3,  unit:'Units',  price:3500, gst:28, hsn:'8708' },
    { sku:'SUS-CAB-052', name:'Control Arm Bush Kit (Front)',          cat:'Suspension',    stock:12, unit:'Kits',   price:350,  gst:18, hsn:'8708' },
    { sku:'SUS-WBR-053', name:'Wheel Bearing Kit Front',               cat:'Suspension',    stock:6,  unit:'Kits',   price:1200, gst:28, hsn:'8482' },
    { sku:'SUS-WBR-054', name:'Wheel Bearing Kit Rear',                cat:'Suspension',    stock:7,  unit:'Kits',   price:1100, gst:28, hsn:'8482' },
    { sku:'SUS-PSF-055', name:'Power Steering Fluid (1L)',              cat:'Suspension',    stock:15, unit:'Ltrs',   price:280,  gst:18, hsn:'3810' },

    // ── CONSUMABLES ─────────────────────────────────────────────────────────
    { sku:'CON-WBL-056', name:'Wiper Blade Front Set (Pair)',           cat:'Consumables',   stock:25, unit:'Sets',   price:450,  gst:12, hsn:'8512' },
    { sku:'CON-WBL-057', name:'Wiper Blade Rear (Universal)',           cat:'Consumables',   stock:20, unit:'Units',  price:220,  gst:12, hsn:'8512' },
    { sku:'CON-CAF-058', name:'Cabin AC Filter (Pollen Filter)',        cat:'Consumables',   stock:18, unit:'Units',  price:380,  gst:12, hsn:'8421' },
    { sku:'CON-ACR-059', name:'AC Refrigerant R134a (1kg can)',         cat:'Consumables',   stock:6,  unit:'Cans',   price:850,  gst:18, hsn:'2903' },
    { sku:'CON-EFL-060', name:'Engine Flush Concentrate (300ml)',       cat:'Consumables',   stock:14, unit:'Bottles',price:280,  gst:18, hsn:'3811' },
    { sku:'CON-FIC-061', name:'Fuel Injector Cleaner (300ml)',          cat:'Consumables',   stock:10, unit:'Bottles',price:350,  gst:18, hsn:'3811' },
    { sku:'CON-RDF-062', name:'Radiator Flush Solution (250ml)',        cat:'Consumables',   stock:12, unit:'Bottles',price:220,  gst:18, hsn:'3820' },
    { sku:'CON-GOL-063', name:'Gear Oil 75W-90 GL-4 (1L)',             cat:'Consumables',   stock:16, unit:'Ltrs',   price:420,  gst:18, hsn:'2710' },
    { sku:'CON-DFL-064', name:'Differential Fluid 80W-90 (1L)',        cat:'Consumables',   stock:8,  unit:'Ltrs',   price:380,  gst:18, hsn:'2710' },
    { sku:'CON-ARS-065', name:'Anti-Rust Spray 500ml',                 cat:'Consumables',   stock:0,  unit:'Cans',   price:180,  gst:18, hsn:'8479' },
    { sku:'CON-TLK-066', name:'Thread Lock Compound (Red 50ml)',       cat:'Consumables',   stock:9,  unit:'Tubes',  price:150,  gst:18, hsn:'3506' },
    { sku:'CON-SGR-067', name:'Silicone Grease 100g (Multipurpose)',   cat:'Consumables',   stock:11, unit:'Tubes',  price:120,  gst:18, hsn:'2710' },
  ];
  for (const it of items) {
    const st = it.stock > 5 ? 'IN STOCK' : it.stock > 0 ? 'LOW STOCK' : 'OUT OF STOCK';
    ins.run(it.sku, it.name, it.cat, it.stock, it.unit, it.price, it.gst, it.hsn, st, workshopId);
  }
}

// ── Seed demo data ─────────────────────────────────────────────────────────
const existingWorkshop = db.prepare('SELECT id FROM users WHERE email = ?').get('workshop@citygarage.in') as any;

if (!existingWorkshop) {
  const pwHash = bcrypt.hashSync('Workshop@123', 10);
  const wResult = db.prepare(
    'INSERT INTO users (email, password_hash, role, name, phone) VALUES (?,?,?,?,?)'
  ).run('workshop@citygarage.in', pwHash, 'workshop', 'Rajesh Kumar', '+91 91234 56789');
  const wId = wResult.lastInsertRowid as number;

  db.prepare(
    'INSERT INTO workshop_profiles (user_id, garage_name, gstin, address, employee_role, is_owner_role) VALUES (?,?,?,?,?,?)'
  ).run(wId, 'City Garage Mumbai', '27AAAAA111AA1Z1', '429 Link Road, Opp. Metro Stn, Andheri W, Mumbai, MH 400053', 'Workshop Owner', 1);

  // Seed job cards
  const seedCards = [
    { id: 'JC-8821', reg: 'MH 12 PQ 4567', model: 'BMW X5', phone: '+91 91234 56789', name: 'Aashish Gupta', desc: 'Brake pedal spongy feeling. Full diagnostic requested.', est: 12400, status: 'IN SERVICE', eta: '45m', prog: 65, date: '2026-06-13', services: ['Brake Pad Replacement', 'ECU Tuning'] },
    { id: 'JC-8824', reg: 'MH 01 AB 1234', model: 'Tesla Model 3', phone: '+91 98765 01234', name: 'Nikhil Mehta', desc: 'Thermal sensor replacement required.', est: 8200, status: 'WAITING FOR PARTS', eta: 'Delayed', prog: 20, date: '2026-06-12', services: ['Thermal Management Sensor Replacement'] },
    { id: 'JC-8819', reg: 'MH 04 CJ 9999', model: 'Audi RS7', phone: '+91 76543 21098', name: 'Rohan Deshmukh', desc: 'Full detailing + annual service.', est: 28500, status: 'COMPLETED', eta: 'Ready', prog: 100, date: '2026-06-11', services: ['Annual Service', 'Ceramic Coating'] },
  ];
  const insCard = db.prepare('INSERT OR IGNORE INTO job_cards (id, reg_number, make_model, phone, customer_name, description, total_estimate, status, eta, progress_percent, check_in_date, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  const insSvc = db.prepare('INSERT INTO job_card_services (job_card_id, service_name) VALUES (?,?)');
  for (const jc of seedCards) {
    insCard.run(jc.id, jc.reg, jc.model, jc.phone, jc.name, jc.desc, jc.est, jc.status, jc.eta, jc.prog, jc.date, wId);
    for (const s of jc.services) insSvc.run(jc.id, s);
  }

  // Seed inventory — comprehensive Indian automotive parts catalogue
  seedInventory(wId);

  // Seed invoice with CGST+SGST
  const invId = 'AF-99281';
  db.prepare('INSERT OR IGNORE INTO invoices (id, date, vehicle_name, reg_number, odometer, parts_subtotal, labor_subtotal, cgst, sgst, gst, total, status, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    invId, '2026-06-13', 'Mahindra XUV700', 'MH 12 TV 8829', '24,512', 7850, 2050, 891, 891, 1782, 11682, 'COMPLETED', wId
  );
  const invItems = [
    { name: 'Synthetic Engine Oil (5L)', cat: 'Parts / Consumable', qty: 1, price: 4250, gstRate: 18 },
    { name: 'Premium Brake Pads (Front)', cat: 'Parts / Safety', qty: 2, price: 1800, gstRate: 28 },
    { name: 'General Service Labor', cat: 'Labor / Inspection', qty: 1, price: 1200, gstRate: 18 },
    { name: 'Brake Bleeding & Calibration', cat: 'Labor / Technical', qty: 1, price: 850, gstRate: 18 },
  ];
  for (const it of invItems) {
    const lineTotal = it.qty * it.price;
    const gstAmt = Math.round(lineTotal * it.gstRate / 100);
    db.prepare('INSERT INTO invoice_items (invoice_id, name, category, qty, unit_price, gst_rate, gst_amount, total) VALUES (?,?,?,?,?,?,?,?)').run(invId, it.name, it.cat, it.qty, it.price, it.gstRate, gstAmt, lineTotal);
  }

  // Seed appointments
  const insAppt = db.prepare('INSERT OR IGNORE INTO appointments (id, customer_name, phone, vehicle_name, reg_number, date, time, service_type, status, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?)');
  insAppt.run('APP-1102', 'Karan Sharma', '+91 98765 01234', 'Mahindra XUV700', 'MH 12 TV 8829', '2026-06-16', '11:00 AM', 'Periodic 60k kms Major Tune-up', 'CONFIRMED', wId);
  insAppt.run('APP-1103', 'David Miller', '+91 91122 33445', 'Hyundai Verna', 'MH 12 PQ 2201', '2026-06-15', '02:30 PM', 'Brake Pad Diagnostic & Flush', 'PENDING', wId);

  // Seed messages
  const insMsg = db.prepare('INSERT OR IGNORE INTO messages (id, sender, text, timestamp, customer_name, workshop_id) VALUES (?,?,?,?,?,?)');
  insMsg.run('chat-1', 'user', 'Hi Rajesh! Can I check if you have front brake pads for XUV700 in stock?', '2:30 PM', 'Karan Sharma', wId);
  insMsg.run('chat-2', 'mechanic', 'Yes Karan! We have them OEM Certified in stock. We can reserve a repair bay for you.', '2:35 PM', 'Karan Sharma', wId);
  insMsg.run('chat-3', 'user', 'Brilliant, I will book the 11:00 AM slot on Monday.', '2:38 PM', 'Karan Sharma', wId);
  insMsg.run('chat-4', 'user', 'Can I start the engine diagnostics?', '3:01 PM', 'Karan Sharma', wId);
}

const existingOwner = db.prepare('SELECT id FROM users WHERE email = ?').get('owner@garagepro.in') as any;
if (!existingOwner) {
  const ownerHash = bcrypt.hashSync('Owner@123', 10);
  const oResult = db.prepare(
    'INSERT INTO users (email, password_hash, role, name, phone) VALUES (?,?,?,?,?)'
  ).run('owner@garagepro.in', ownerHash, 'owner', 'Karan Sharma', '+91 98765 01234');
  db.prepare('INSERT INTO owner_profiles (user_id, vehicle_make_model, vehicle_reg_no) VALUES (?,?,?)').run(oResult.lastInsertRowid, 'Mahindra XUV700', 'MH 12 TV 8829');
}

// ── In-memory OTP store (userId → { otp, expiresAt }) ─────────────────────
const otpStore = new Map<number, { otp: string; expiresAt: number }>();

// ── Health check ───────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// ── Auth middleware ─────────────────────────────────────────────────────────
function requireAuth(req: any, res: any, next: any) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET) as { userId: number; role: string };
    req.userId = payload.userId;
    req.userRole = payload.role;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function getWorkshopId(userId: number, role: string): number {
  if (role === 'workshop') return userId;
  const ws = db.prepare('SELECT id FROM users WHERE role = ? LIMIT 1').get('workshop') as any;
  return ws?.id || 1;
}

// ── Auth routes ────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Identifier and password are required' });

  const identifier = (email as string).trim();
  let user: any = null;

  if (identifier.includes('@')) {
    // Email login
    user = db.prepare('SELECT * FROM users WHERE email = ?').get(identifier.toLowerCase());
  } else {
    const digitsOnly = identifier.replace(/\D/g, '');
    if (digitsOnly.length >= 7) {
      // Phone login — match last 8 digits (flexible for +91 prefix variants)
      const all = db.prepare('SELECT * FROM users').all() as any[];
      const last8 = digitsOnly.slice(-8);
      user = all.find(u => (u.phone || '').replace(/\D/g, '').endsWith(last8)) || null;
    }
    if (!user) {
      // Name fallback (case-insensitive)
      user = db.prepare('SELECT * FROM users WHERE LOWER(name) = ?').get(identifier.toLowerCase());
    }
  }

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'No account found with those credentials. Check your email, phone, or name.' });
  }

  const token = jwt.sign({ userId: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
  let profile: any = null;
  if (user.role === 'workshop') {
    profile = db.prepare('SELECT * FROM workshop_profiles WHERE user_id = ?').get(user.id);
  } else {
    profile = db.prepare('SELECT * FROM owner_profiles WHERE user_id = ?').get(user.id);
  }

  res.json({ token, user: { id: user.id, email: user.email, name: user.name, phone: user.phone, role: user.role, profile } });
});

app.post('/api/auth/register', (req, res) => {
  const { email, password, name, phone, role, garageName, gstin, vehicleMakeModel, vehicleRegNo, isOwnerRole, employeeRole } = req.body;
  if (!email || !password || !name || !role) return res.status(400).json({ error: 'Required fields missing' });

  const normalEmail = (email as string).toLowerCase().trim();

  // Exact email duplicate check
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalEmail) as any;
  if (existing) return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });

  // Phone duplicate check: if phone matches an auto-created account ({10digits}@garagepro.in),
  // upgrade that account to use the real email + new password instead of creating a duplicate
  let userId = 0;
  let isUpgrade = false;
  const phoneDigits = (phone || '').replace(/\D/g, '');
  if (phoneDigits.length >= 10) {
    const autoEmail = `${phoneDigits.slice(-10)}@garagepro.in`;
    const autoAccount = db.prepare('SELECT * FROM users WHERE email = ? AND role = ?').get(autoEmail, 'owner') as any;
    if (autoAccount) {
      // Upgrade the auto-created account with real email + new password
      const hash = bcrypt.hashSync(password as string, 10);
      db.prepare('UPDATE users SET email=?, password_hash=?, name=?, phone=? WHERE id=?').run(
        normalEmail, hash, name, phone || '', autoAccount.id
      );
      if (vehicleMakeModel || vehicleRegNo) {
        db.prepare('UPDATE owner_profiles SET vehicle_make_model=?, vehicle_reg_no=? WHERE user_id=?').run(
          vehicleMakeModel || '', vehicleRegNo || '', autoAccount.id
        );
      }
      userId = autoAccount.id;
      isUpgrade = true;
    }
  }

  if (!isUpgrade) {
    const hash = bcrypt.hashSync(password as string, 10);
    const result = db.prepare('INSERT INTO users (email, password_hash, role, name, phone) VALUES (?,?,?,?,?)').run(
      normalEmail, hash, role, name, phone || ''
    );
    userId = result.lastInsertRowid as number;

    if (role === 'workshop') {
      db.prepare('INSERT INTO workshop_profiles (user_id, garage_name, gstin, employee_role, is_owner_role) VALUES (?,?,?,?,?)').run(
        userId, garageName || 'My Garage', gstin || '', employeeRole || (isOwnerRole ? 'Workshop Owner' : 'Mechanic'), isOwnerRole ? 1 : 0
      );
    } else {
      db.prepare('INSERT INTO owner_profiles (user_id, vehicle_make_model, vehicle_reg_no) VALUES (?,?,?)').run(
        userId, vehicleMakeModel || '', vehicleRegNo || ''
      );
    }
  }

  const profile = role === 'workshop'
    ? db.prepare('SELECT * FROM workshop_profiles WHERE user_id = ?').get(userId)
    : db.prepare('SELECT * FROM owner_profiles WHERE user_id = ?').get(userId);

  const token = jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: '30d' });
  res.status(201).json({ token, user: { id: userId, email: normalEmail, name, phone: phone || '', role, profile } });
});

app.get('/api/auth/me', requireAuth, (req: any, res) => {
  const user = db.prepare('SELECT id, email, name, phone, role FROM users WHERE id = ?').get(req.userId) as any;
  if (!user) return res.status(404).json({ error: 'User not found' });
  let profile: any = null;
  if (user.role === 'workshop') {
    profile = db.prepare('SELECT * FROM workshop_profiles WHERE user_id = ?').get(user.id);
  } else {
    profile = db.prepare('SELECT * FROM owner_profiles WHERE user_id = ?').get(user.id);
  }
  res.json({ ...user, profile });
});

// ── Customer lookup & auto-provisioning helpers ────────────────────────────
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

function findCustomerByPhone(phone: string): any {
  const digits = normalizePhone(phone);
  if (!digits || digits.length < 6) return null;
  const all = db.prepare("SELECT * FROM users WHERE role = 'owner'").all() as any[];
  return all.find(u => normalizePhone(u.phone || '').endsWith(digits.slice(-8))) || null;
}

function generateCustomerCredentials(name: string, phone: string) {
  const firstName = (name.trim().split(' ')[0] || 'Customer');
  const digits = normalizePhone(phone);
  const email = `${digits || Date.now()}@garagepro.in`;
  const tempPassword = `${firstName}${digits.slice(-4)}@GP`;
  return { email, tempPassword };
}

// ── Customer lookup ──────────────────────────────────────────────────────────
app.get('/api/customers/lookup', requireAuth, (req: any, res) => {
  if (req.userRole !== 'workshop') return res.status(403).json({ error: 'Workshop only' });
  const phone = (req.query.phone as string) || '';
  if (!phone) return res.json({ found: false });

  const customer = findCustomerByPhone(phone);
  if (!customer) return res.json({ found: false });

  const profile = db.prepare('SELECT * FROM owner_profiles WHERE user_id = ?').get(customer.id) as any;
  return res.json({
    found: true,
    customer: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      vehicleMakeModel: profile?.vehicle_make_model || '',
      vehicleRegNo: profile?.vehicle_reg_no || '',
    },
  });
});

// ── Job cards ───────────────────────────────────────────────────────────────
app.get('/api/jobcards', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  const cards = db.prepare('SELECT * FROM job_cards WHERE workshop_id = ? ORDER BY created_at DESC').all(wsId) as any[];
  for (const c of cards) {
    c.services = (db.prepare('SELECT service_name FROM job_card_services WHERE job_card_id = ?').all(c.id) as any[]).map(r => r.service_name);
  }
  res.json(cards);
});

app.post('/api/jobcards', requireAuth, (req: any, res) => {
  const { regNumber, makeModel, phone, customerName, description, services, totalEstimate } = req.body;
  const wsId = getWorkshopId(req.userId, req.userRole);
  const id = `JC-${Math.floor(1000 + Math.random() * 9000)}`;
  const today = new Date().toISOString().split('T')[0];

  db.prepare('INSERT INTO job_cards (id, reg_number, make_model, phone, customer_name, description, total_estimate, status, eta, progress_percent, check_in_date, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
    id, regNumber, makeModel, phone || '', customerName || '', description || '', totalEstimate || 0, 'IN SERVICE', '4.5 Hrs', 10, today, wsId
  );

  const svcList: string[] = services || [];
  for (const s of svcList) {
    db.prepare('INSERT INTO job_card_services (job_card_id, service_name) VALUES (?,?)').run(id, s);
  }

  // Auto-generate invoice
  const invId = `AF-${Math.floor(10000 + Math.random() * 90000)}`;
  const partsSubtotal = Math.round((totalEstimate || 0) * 0.70);
  const laborSubtotal = Math.round((totalEstimate || 0) * 0.15);
  const taxable = partsSubtotal + laborSubtotal;
  const cgst = Math.round(taxable * 0.09);
  const sgst = Math.round(taxable * 0.09);
  const gst = cgst + sgst;
  const total = taxable + gst;

  db.prepare('INSERT INTO invoices (id, date, vehicle_name, reg_number, odometer, parts_subtotal, labor_subtotal, cgst, sgst, gst, total, status, job_card_id, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    invId, today, makeModel, regNumber, '0', partsSubtotal, laborSubtotal, cgst, sgst, gst, total, 'PENDING', id, wsId
  );
  if (svcList.length > 0) {
    const perSvc = Math.round((totalEstimate || 0) / svcList.length);
    for (const s of svcList) {
      const gstAmt = Math.round(perSvc * 0.18);
      db.prepare('INSERT INTO invoice_items (invoice_id, name, category, qty, unit_price, gst_rate, gst_amount, total) VALUES (?,?,?,?,?,?,?,?)').run(invId, s, 'Service', 1, perSvc, 18, gstAmt, perSvc);
    }
  }

  // ── Customer lookup (no auto-creation) ───────────────────────────────────
  let customerInfo: any = null;
  const phoneTrimmed = (phone || '').trim();
  const existingCustomer = phoneTrimmed ? findCustomerByPhone(phoneTrimmed) : null;
  if (existingCustomer) {
    customerInfo = { isNew: false, id: existingCustomer.id, name: existingCustomer.name, email: existingCustomer.email };
  }

  const card = db.prepare('SELECT * FROM job_cards WHERE id = ?').get(id) as any;
  card.services = svcList;
  res.status(201).json({ ...card, customer: customerInfo });
});

app.put('/api/jobcards/:id', requireAuth, (req: any, res) => {
  const { status } = req.body;
  const { id } = req.params;
  const prog = status === 'COMPLETED' ? 100 : status === 'WAITING FOR PARTS' ? 20 : 65;
  db.prepare('UPDATE job_cards SET status = ?, progress_percent = ? WHERE id = ?').run(status, prog, id);
  const card = db.prepare('SELECT * FROM job_cards WHERE id = ?').get(id) as any;
  if (card) card.services = (db.prepare('SELECT service_name FROM job_card_services WHERE job_card_id = ?').all(id) as any[]).map(r => r.service_name);
  res.json(card);
});

// ── Inventory ───────────────────────────────────────────────────────────────
app.get('/api/inventory', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  res.json(db.prepare('SELECT * FROM inventory_items WHERE workshop_id = ? ORDER BY created_at DESC').all(wsId));
});

app.post('/api/inventory', requireAuth, (req: any, res) => {
  const { name, category, stock, unit, price, gstRate, hsnCode } = req.body;
  const wsId = getWorkshopId(req.userId, req.userRole);
  const sku = `SK-PRT-${Math.floor(100 + Math.random() * 900)}`;
  const st = stock > 5 ? 'IN STOCK' : stock > 0 ? 'LOW STOCK' : 'OUT OF STOCK';
  db.prepare('INSERT INTO inventory_items (sku, name, category, stock, unit, price, gst_rate, hsn_code, status, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    sku, name, category || '', stock || 0, unit || 'Units', price || 0, gstRate || 18, hsnCode || '', st, wsId
  );
  res.status(201).json(db.prepare('SELECT * FROM inventory_items WHERE sku = ?').get(sku));
});

app.patch('/api/inventory/:sku/stock', requireAuth, (req: any, res) => {
  const { qty } = req.body;
  const { sku } = req.params;
  const item = db.prepare('SELECT * FROM inventory_items WHERE sku = ?').get(sku) as any;
  if (!item) return res.status(404).json({ error: 'Item not found' });
  const newStock = item.stock + qty;
  const st = newStock > 5 ? 'IN STOCK' : newStock > 0 ? 'LOW STOCK' : 'OUT OF STOCK';
  db.prepare('UPDATE inventory_items SET stock = ?, status = ? WHERE sku = ?').run(newStock, st, sku);
  res.json(db.prepare('SELECT * FROM inventory_items WHERE sku = ?').get(sku));
});

// ── Invoices ────────────────────────────────────────────────────────────────
app.get('/api/invoices', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  const invs = db.prepare('SELECT * FROM invoices WHERE workshop_id = ? ORDER BY created_at DESC').all(wsId) as any[];
  for (const inv of invs) {
    inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(inv.id);
  }
  res.json(invs);
});

app.patch('/api/invoices/:id/pay', requireAuth, (req: any, res) => {
  db.prepare("UPDATE invoices SET status = 'COMPLETED' WHERE id = ?").run(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as any;
  if (inv) inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(req.params.id);
  res.json(inv);
});

// ── Appointments ────────────────────────────────────────────────────────────
app.get('/api/appointments', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  res.json(db.prepare('SELECT * FROM appointments WHERE workshop_id = ? ORDER BY date DESC, time DESC').all(wsId));
});

app.post('/api/appointments', requireAuth, (req: any, res) => {
  const { customerName, phone, vehicleName, regNumber, date, time, serviceType, status, notes } = req.body;
  const wsId = getWorkshopId(req.userId, req.userRole);
  const id = `APP-${Math.floor(1001 + Math.random() * 8999)}`;
  db.prepare('INSERT INTO appointments (id, customer_name, phone, vehicle_name, reg_number, date, time, service_type, status, notes, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
    id, customerName, phone || '', vehicleName || '', regNumber || '', date || '', time || '', serviceType || '', status || 'CONFIRMED', notes || '', wsId
  );
  res.status(201).json(db.prepare('SELECT * FROM appointments WHERE id = ?').get(id));
});

app.put('/api/appointments/:id', requireAuth, (req: any, res) => {
  const { customerName, phone, vehicleName, regNumber, date, time, serviceType, status, notes } = req.body;
  db.prepare('UPDATE appointments SET customer_name=?,phone=?,vehicle_name=?,reg_number=?,date=?,time=?,service_type=?,status=?,notes=? WHERE id=?').run(
    customerName, phone || '', vehicleName || '', regNumber || '', date || '', time || '', serviceType || '', status, notes || '', req.params.id
  );
  res.json(db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id));
});

app.delete('/api/appointments/:id', requireAuth, (req: any, res) => {
  db.prepare('DELETE FROM appointments WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ── Messages ────────────────────────────────────────────────────────────────
app.get('/api/messages', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  res.json(db.prepare('SELECT * FROM messages WHERE workshop_id = ? ORDER BY created_at ASC').all(wsId));
});

app.post('/api/messages', requireAuth, (req: any, res) => {
  const { sender, text, timestamp, customerName } = req.body;
  const wsId = getWorkshopId(req.userId, req.userRole);
  const id = `chat-${Date.now()}`;
  db.prepare('INSERT INTO messages (id, sender, text, timestamp, customer_name, workshop_id) VALUES (?,?,?,?,?,?)').run(id, sender, text, timestamp || '', customerName || '', wsId);
  res.status(201).json(db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
});

// ── Password reset request ──────────────────────────────────────────────────
app.post('/api/auth/reset-request', (req, res) => {
  const { identifier } = req.body;
  if (!identifier) return res.status(400).json({ error: 'Email or phone required' });

  let user: any = null;
  const id = (identifier as string).trim();
  if (id.includes('@')) {
    user = db.prepare('SELECT * FROM users WHERE email = ?').get(id.toLowerCase());
  } else {
    const digits = id.replace(/\D/g, '').slice(-8);
    const all = db.prepare('SELECT * FROM users').all() as any[];
    user = all.find(u => (u.phone || '').replace(/\D/g, '').endsWith(digits)) || null;
    if (!user) user = db.prepare('SELECT * FROM users WHERE LOWER(name) = ?').get(id.toLowerCase());
  }

  if (!user) return res.status(404).json({ error: 'No account found with that email or phone number.' });

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  otpStore.set(user.id, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });

  res.json({
    success: true,
    userId: user.id,
    method: 'email',
    otp,
    phone: user.phone || '',
    email: user.email,
    name: user.name,
  });
});

// ── Password reset confirm ────────────────────────────────────────────────
app.post('/api/auth/reset-confirm', (req, res) => {
  const { identifier, otp, newPassword } = req.body;
  if (!identifier || !otp || !newPassword) return res.status(400).json({ error: 'All fields required' });
  if ((newPassword as string).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const id = (identifier as string).trim();
  let user: any = null;
  if (id.includes('@')) {
    user = db.prepare('SELECT * FROM users WHERE email = ?').get(id.toLowerCase());
  } else {
    const digits = id.replace(/\D/g, '').slice(-8);
    const all = db.prepare('SELECT * FROM users').all() as any[];
    user = all.find(u => (u.phone || '').replace(/\D/g, '').endsWith(digits)) || null;
    if (!user) user = db.prepare('SELECT * FROM users WHERE LOWER(name) = ?').get(id.toLowerCase());
  }

  if (!user) return res.status(404).json({ error: 'No account found with that identifier.' });

  const stored = otpStore.get(user.id);
  if (!stored) return res.status(400).json({ error: 'No reset code found. Please request a new one.' });
  if (Date.now() > stored.expiresAt) {
    otpStore.delete(user.id);
    return res.status(400).json({ error: 'Reset code has expired. Please request a new one.' });
  }
  if (stored.otp !== (otp as string).trim()) {
    return res.status(400).json({ error: 'Incorrect reset code. Please check and try again.' });
  }

  const newHash = bcrypt.hashSync(newPassword as string, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
  otpStore.delete(user.id);

  res.json({ success: true, name: user.name, email: user.email });
});

// ── Admin: wipe operational data only (user accounts are NEVER deleted) ─────
app.post('/api/admin/reset', (req, res) => {
  const { confirm } = req.body;
  if (confirm !== 'WIPE_ALL') return res.status(400).json({ error: 'Send { confirm: "WIPE_ALL" } to confirm' });

  // Only delete operational / transactional data — user accounts always survive
  db.exec(`
    DELETE FROM messages;
    DELETE FROM appointments;
    DELETE FROM invoice_items;
    DELETE FROM invoices;
    DELETE FROM job_card_services;
    DELETE FROM job_cards;
    DELETE FROM inventory_items;
  `);

  // Ensure demo workshop account exists
  let workshopUser = db.prepare('SELECT id FROM users WHERE email = ?').get('workshop@citygarage.in') as any;
  if (!workshopUser) {
    const pwHash = bcrypt.hashSync('Workshop@123', 10);
    const wResult = db.prepare('INSERT INTO users (email, password_hash, role, name, phone) VALUES (?,?,?,?,?)').run(
      'workshop@citygarage.in', pwHash, 'workshop', 'Rajesh Kumar', '+91 91234 56789'
    );
    workshopUser = { id: wResult.lastInsertRowid };
    db.prepare('INSERT OR IGNORE INTO workshop_profiles (user_id, garage_name, gstin, address, employee_role, is_owner_role) VALUES (?,?,?,?,?,?)').run(
      workshopUser.id, 'City Garage Mumbai', '27AAAAA111AA1Z1', '429 Link Road, Opp. Metro Stn, Andheri W, Mumbai, MH 400053', 'Workshop Owner', 1
    );
  }

  // Ensure demo owner account exists
  const existingOwner = db.prepare('SELECT id FROM users WHERE email = ?').get('owner@garagepro.in') as any;
  if (!existingOwner) {
    const ownerHash = bcrypt.hashSync('Owner@123', 10);
    const oResult = db.prepare('INSERT INTO users (email, password_hash, role, name, phone) VALUES (?,?,?,?,?)').run(
      'owner@garagepro.in', ownerHash, 'owner', 'Karan Sharma', '+91 98765 01234'
    );
    db.prepare('INSERT OR IGNORE INTO owner_profiles (user_id, vehicle_make_model, vehicle_reg_no) VALUES (?,?,?)').run(
      oResult.lastInsertRowid, 'Mahindra XUV700', 'MH 12 TV 8829'
    );
  }

  seedInventory(workshopUser.id);

  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c;
  res.json({ success: true, message: `Operational data cleared and inventory reseeded. ${totalUsers} user account(s) preserved.` });
});

// ── Admin: list all users (workshop only) ───────────────────────────────────
app.get('/api/admin/users', requireAuth, (req: any, res) => {
  if (req.userRole !== 'workshop') return res.status(403).json({ error: 'Workshop access only' });
  const users = db.prepare(`
    SELECT u.id, u.email, u.name, u.phone, u.role, u.created_at,
           op.vehicle_make_model, op.vehicle_reg_no
    FROM users u
    LEFT JOIN owner_profiles op ON op.user_id = u.id
    ORDER BY u.created_at DESC
  `).all();
  res.json(users);
});

// ── Admin: delete a user account (workshop only, cannot delete demo accounts) ─
app.delete('/api/admin/users/:id', requireAuth, (req: any, res) => {
  if (req.userRole !== 'workshop') return res.status(403).json({ error: 'Workshop access only' });
  const userId = Number(req.params.id);
  const user = db.prepare('SELECT email FROM users WHERE id = ?').get(userId) as any;
  if (!user) return res.status(404).json({ error: 'User not found' });
  const demoEmails = ['workshop@citygarage.in', 'owner@garagepro.in'];
  if (demoEmails.includes(user.email)) return res.status(400).json({ error: 'Cannot delete demo accounts' });
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  res.json({ success: true, deleted: user.email });
});

// ── Profile updates ─────────────────────────────────────────────────────────
app.put('/api/profile/workshop', requireAuth, (req: any, res) => {
  const { name, phone, employeeRole, isOwnerRole, garageName, gstin } = req.body;
  db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(name, phone || '', req.userId);
  db.prepare('UPDATE workshop_profiles SET employee_role=?, is_owner_role=?, garage_name=?, gstin=? WHERE user_id=?').run(employeeRole || '', isOwnerRole ? 1 : 0, garageName || '', gstin || '', req.userId);
  res.json({ success: true });
});

app.put('/api/profile/owner', requireAuth, (req: any, res) => {
  const { name, phone, vehicleMakeModel, vehicleRegNo } = req.body;
  db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(name, phone || '', req.userId);
  db.prepare('UPDATE owner_profiles SET vehicle_make_model=?, vehicle_reg_no=? WHERE user_id=?').run(vehicleMakeModel || '', vehicleRegNo || '', req.userId);
  res.json({ success: true });
});

// ── Analytics ───────────────────────────────────────────────────────────────
app.get('/api/analytics/kpis', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);

  const totalJobs = (db.prepare('SELECT COUNT(*) as c FROM job_cards WHERE workshop_id=?').get(wsId) as any).c;
  const completedJobs = (db.prepare("SELECT COUNT(*) as c FROM job_cards WHERE workshop_id=? AND status='COMPLETED'").get(wsId) as any).c;
  const inServiceJobs = (db.prepare("SELECT COUNT(*) as c FROM job_cards WHERE workshop_id=? AND status='IN SERVICE'").get(wsId) as any).c;
  const waitingJobs = (db.prepare("SELECT COUNT(*) as c FROM job_cards WHERE workshop_id=? AND status='WAITING FOR PARTS'").get(wsId) as any).c;

  const totalRevenue = (db.prepare("SELECT COALESCE(SUM(total),0) as s FROM invoices WHERE workshop_id=? AND status='COMPLETED'").get(wsId) as any).s;
  const pendingRevenue = (db.prepare("SELECT COALESCE(SUM(total),0) as s FROM invoices WHERE workshop_id=? AND status='PENDING'").get(wsId) as any).s;
  const totalGstCollected = (db.prepare("SELECT COALESCE(SUM(gst),0) as s FROM invoices WHERE workshop_id=? AND status='COMPLETED'").get(wsId) as any).s;

  const totalInventoryValue = (db.prepare('SELECT COALESCE(SUM(CAST(stock AS REAL)*price),0) as v FROM inventory_items WHERE workshop_id=?').get(wsId) as any).v;
  const lowStockCount = (db.prepare("SELECT COUNT(*) as c FROM inventory_items WHERE workshop_id=? AND status IN ('LOW STOCK','OUT OF STOCK')").get(wsId) as any).c;

  const confirmedAppts = (db.prepare("SELECT COUNT(*) as c FROM appointments WHERE workshop_id=? AND status='CONFIRMED'").get(wsId) as any).c;

  res.json({ totalJobs, completedJobs, inServiceJobs, waitingJobs, totalRevenue, pendingRevenue, totalGstCollected, totalInventoryValue, lowStockCount, confirmedAppts });
});

app.get('/api/analytics/revenue', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const now = new Date();
  const result = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const row = db.prepare("SELECT COALESCE(SUM(parts_subtotal),0) as parts, COALESCE(SUM(labor_subtotal),0) as labor, COALESCE(SUM(total),0) as total FROM invoices WHERE workshop_id=? AND strftime('%Y-%m', date)=?").get(wsId, ym) as any;
    result.push({ month: months[d.getMonth()], parts: +(row.parts / 100000).toFixed(2), labor: +(row.labor / 100000).toFixed(2), total: +(row.total / 100000).toFixed(2) });
  }
  res.json(result);
});

app.get('/api/analytics/brands', requireAuth, (req: any, res) => {
  const wsId = getWorkshopId(req.userId, req.userRole);
  const rows = db.prepare(`
    SELECT
      CASE
        WHEN make_model LIKE '%Maruti%' OR make_model LIKE '%Swift%' OR make_model LIKE '%Baleno%' OR make_model LIKE '%Alto%' THEN 'Maruti Suzuki'
        WHEN make_model LIKE '%Hyundai%' OR make_model LIKE '%Verna%' OR make_model LIKE '%Creta%' THEN 'Hyundai'
        WHEN make_model LIKE '%Mahindra%' OR make_model LIKE '%XUV%' OR make_model LIKE '%Thar%' THEN 'Mahindra'
        WHEN make_model LIKE '%Tata%' OR make_model LIKE '%Nexon%' OR make_model LIKE '%Harrier%' THEN 'Tata Motors'
        WHEN make_model LIKE '%BMW%' THEN 'BMW'
        WHEN make_model LIKE '%Tesla%' THEN 'Tesla'
        WHEN make_model LIKE '%Audi%' THEN 'Audi'
        ELSE 'Others'
      END as brand,
      COUNT(*) as count
    FROM job_cards WHERE workshop_id=?
    GROUP BY brand ORDER BY count DESC LIMIT 6
  `).all(wsId) as any[];
  const total = rows.reduce((s, r) => s + r.count, 0) || 1;
  res.json(rows.map(r => ({ brand: r.brand, count: r.count, percentage: Math.round((r.count / total) * 100) })));
});

// ── Serve Vite build in production ──────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
}

app.listen(PORT, () => {
  console.log(`\n  GaragePro API  →  http://localhost:${PORT}\n`);
  console.log('  Demo credentials:');
  console.log('    Workshop  →  workshop@citygarage.in  /  Workshop@123');
  console.log('    Owner     →  owner@garagepro.in     /  Owner@123\n');
});
