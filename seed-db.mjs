import mysql from 'mysql2/promise';

const connection = await mysql.createConnection(process.env.DATABASE_URL);

// Refund Policy Document
const refundPolicyContent = `
REFUND POLICY - EFFECTIVE DATE: 2024-01-01

1. RETURN WINDOW
   - All returns must be initiated within 30 days of purchase
   - Return window is calculated from the order date
   - Exceptions: Electronics (15 days), Digital Products (no returns)

2. NON-RETURNABLE ITEMS
   - Digital products and software
   - Customized or personalized items
   - Clearance or final sale items
   - Intimate apparel and swimwear
   - Perishable goods

3. PRODUCT CONDITION REQUIREMENTS
   - Unopened: Full refund (100%)
   - Like New: Full refund (100%) - minimal signs of use
   - Good: 90% refund - minor wear, fully functional
   - Fair: 75% refund - visible wear, fully functional
   - Poor: 50% refund - significant wear, fully functional

4. REFUND PROCESSING
   - Approved refunds are processed within 5-7 business days
   - Original shipping costs are non-refundable
   - Return shipping is customer's responsibility unless defective

5. SPECIAL CASES
   - Defective items: Full refund regardless of condition
   - Damaged in shipping: Full refund with photographic evidence
   - Wrong item shipped: Full refund + return shipping covered
`;

const nonReturnableCategories = [
  "Digital Products",
  "Software",
  "Customized Items",
  "Clearance",
  "Final Sale",
  "Perishables"
];

const conditionRequirements = {
  unopened: { refundPercentage: 100, description: "Unopened, original packaging intact" },
  like_new: { refundPercentage: 100, description: "Minimal signs of use" },
  good: { refundPercentage: 90, description: "Minor wear, fully functional" },
  fair: { refundPercentage: 75, description: "Visible wear, fully functional" },
  poor: { refundPercentage: 50, description: "Significant wear, fully functional" }
};

// Insert Refund Policy
await connection.execute(
  `INSERT INTO refundPolicy (version, content, returnWindowDays, nonReturnableCategories, conditionRequirements)
   VALUES (?, ?, ?, ?, ?)`,
  [
    1,
    refundPolicyContent,
    30,
    JSON.stringify(nonReturnableCategories),
    JSON.stringify(conditionRequirements)
  ]
);

console.log('✓ Refund policy inserted');

// Products
const products = [
  { sku: 'LAPTOP-001', name: 'Premium Laptop Pro 15', category: 'Electronics', price: 1299.99, isReturnable: 1 },
  { sku: 'PHONE-001', name: 'Smartphone X Max', category: 'Electronics', price: 899.99, isReturnable: 1 },
  { sku: 'HEADPHONES-001', name: 'Wireless Headphones Pro', category: 'Electronics', price: 199.99, isReturnable: 1 },
  { sku: 'SHIRT-001', name: 'Premium Cotton T-Shirt', category: 'Apparel', price: 49.99, isReturnable: 1 },
  { sku: 'JEANS-001', name: 'Classic Blue Jeans', category: 'Apparel', price: 79.99, isReturnable: 1 },
  { sku: 'SHOES-001', name: 'Running Shoes Pro', category: 'Footwear', price: 129.99, isReturnable: 1 },
  { sku: 'WATCH-001', name: 'Smart Watch Series 5', category: 'Electronics', price: 349.99, isReturnable: 1 },
  { sku: 'BOOK-001', name: 'Advanced JavaScript Guide', category: 'Books', price: 39.99, isReturnable: 1 },
  { sku: 'CAMERA-001', name: 'Digital Camera 4K', category: 'Electronics', price: 599.99, isReturnable: 1 },
  { sku: 'TABLET-001', name: 'Tablet Pro 12 inch', category: 'Electronics', price: 749.99, isReturnable: 1 },
  { sku: 'BACKPACK-001', name: 'Travel Backpack', category: 'Accessories', price: 89.99, isReturnable: 1 },
  { sku: 'MOUSE-001', name: 'Wireless Mouse Pro', category: 'Electronics', price: 59.99, isReturnable: 1 },
  { sku: 'KEYBOARD-001', name: 'Mechanical Keyboard RGB', category: 'Electronics', price: 149.99, isReturnable: 1 },
  { sku: 'MONITOR-001', name: '4K Monitor 27 inch', category: 'Electronics', price: 399.99, isReturnable: 1 },
  { sku: 'SPEAKER-001', name: 'Bluetooth Speaker Max', category: 'Electronics', price: 129.99, isReturnable: 1 }
];

const productResults = [];
for (const product of products) {
  const [result] = await connection.execute(
    `INSERT INTO products (sku, name, category, price, isReturnable) VALUES (?, ?, ?, ?, ?)`,
    [product.sku, product.name, product.category, product.price, product.isReturnable]
  );
  productResults.push({ ...product, id: result.insertId });
}

console.log(`✓ ${products.length} products inserted`);

// Customers with order history
const customers = [
  { email: 'alice.johnson@email.com', name: 'Alice Johnson', phone: '+1-555-0101' },
  { email: 'bob.smith@email.com', name: 'Bob Smith', phone: '+1-555-0102' },
  { email: 'carol.williams@email.com', name: 'Carol Williams', phone: '+1-555-0103' },
  { email: 'david.brown@email.com', name: 'David Brown', phone: '+1-555-0104' },
  { email: 'emma.davis@email.com', name: 'Emma Davis', phone: '+1-555-0105' },
  { email: 'frank.miller@email.com', name: 'Frank Miller', phone: '+1-555-0106' },
  { email: 'grace.wilson@email.com', name: 'Grace Wilson', phone: '+1-555-0107' },
  { email: 'henry.moore@email.com', name: 'Henry Moore', phone: '+1-555-0108' },
  { email: 'iris.taylor@email.com', name: 'Iris Taylor', phone: '+1-555-0109' },
  { email: 'jack.anderson@email.com', name: 'Jack Anderson', phone: '+1-555-0110' },
  { email: 'karen.thomas@email.com', name: 'Karen Thomas', phone: '+1-555-0111' },
  { email: 'leo.jackson@email.com', name: 'Leo Jackson', phone: '+1-555-0112' },
  { email: 'mia.white@email.com', name: 'Mia White', phone: '+1-555-0113' },
  { email: 'noah.harris@email.com', name: 'Noah Harris', phone: '+1-555-0114' },
  { email: 'olivia.martin@email.com', name: 'Olivia Martin', phone: '+1-555-0115' }
];

const customerResults = [];
for (const customer of customers) {
  const [result] = await connection.execute(
    `INSERT INTO customers (email, name, phone, accountStatus, joinedAt) VALUES (?, ?, ?, ?, ?)`,
    [customer.email, customer.name, customer.phone, 'active', new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000)]
  );
  customerResults.push({ ...customer, id: result.insertId });
}

console.log(`✓ ${customers.length} customers inserted`);

// Orders - 3-4 orders per customer with varying dates
const orderDates = [
  new Date(Date.now() - 45 * 24 * 60 * 60 * 1000), // 45 days ago
  new Date(Date.now() - 20 * 24 * 60 * 60 * 1000), // 20 days ago
  new Date(Date.now() - 10 * 24 * 60 * 60 * 1000), // 10 days ago
  new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),  // 5 days ago
];

let orderCount = 0;
for (let i = 0; i < customerResults.length; i++) {
  const customer = customerResults[i];
  const numOrders = Math.floor(Math.random() * 2) + 3; // 3-4 orders per customer
  
  for (let j = 0; j < numOrders; j++) {
    const product = productResults[Math.floor(Math.random() * productResults.length)];
    const quantity = Math.floor(Math.random() * 3) + 1;
    const totalPrice = parseFloat((product.price * quantity).toFixed(2));
    const orderDate = orderDates[j % orderDates.length];
    
    await connection.execute(
      `INSERT INTO orders (customerId, productId, quantity, totalPrice, orderDate) VALUES (?, ?, ?, ?, ?)`,
      [customer.id, product.id, quantity, totalPrice, orderDate]
    );
    orderCount++;
  }
}

console.log(`✓ ${orderCount} orders inserted`);

await connection.end();
console.log('\n✅ Database seeding completed successfully!');
