const Sale = require('../models/Sale');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const InventoryLog = require('../models/InventoryLog');
const Notification = require('../models/Notification');
const { logAction } = require('../utils/auditLogger');
const {
  getCurrentIndianTime,
  getSaleDateFields,
  getSaleTimestamp
} = require('../utils/indiaDateTime');

exports.createSale = async (req, res) => {
  const {
    customerId,
    warehouseId,
    items, // [{ productId, price, quantity, tax, discount }]
    subTotal,
    tax,
    discount,
    grandTotal,
    paymentMethod,
    paymentDetails, // { cash, upi, card }
    amountPaid,
    changeReturned,
    description,
    date
  } = req.body;

  if (!customerId || !warehouseId || !items || items.length === 0 || grandTotal === undefined) {
    return res.status(400).json({ success: false, message: 'Invalid POS sale payload' });
  }

  try {
    const currentTime = getCurrentIndianTime();
    const saleTimestamp = getSaleTimestamp(date, currentTime);
    const { saleDate, saleTime, saleMonth, saleYear } = getSaleDateFields(saleTimestamp);

    // 1. Generate sequential Invoice Number by finding the highest previous number
    const lastSale = await Sale.findOne().sort({ _id: -1 });
    let nextNum = 1;
    if (lastSale && lastSale.invoiceNumber) {
      const match = lastSale.invoiceNumber.match(/\d+/);
      if (match) {
        nextNum = parseInt(match[0], 10) + 1;
      }
    }
    const invoiceNumber = `INV-${String(nextNum).padStart(6, '0')}`;

    // Validate customer and warehouse exist
    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }

    // Load and validate all products together, then persist stock and logs in batches.
    const productIds = [...new Set(items.map((item) => String(item.productId)))];
    const products = await Product.find({ _id: { $in: productIds } });
    const productsById = new Map(products.map((product) => [product._id.toString(), product]));
    const quantityByProduct = new Map();
    const processedItems = [];

    for (const item of items) {
      const { productId, price, quantity, tax: itemTax, discount: itemDiscount } = item;
      const qty = Number(quantity);
      const product = productsById.get(String(productId));
      if (!product) {
        return res.status(404).json({ success: false, message: `Product not found: ${productId}` });
      }

      const totalQty = (quantityByProduct.get(String(productId)) || 0) + qty;
      quantityByProduct.set(String(productId), totalQty);

      processedItems.push({
        product: productId,
        productName: product.name,
        productCode: product.code,
        price: Number(price),
        quantity: qty,
        tax: Number(itemTax) || 0,
        discount: Number(itemDiscount) || 0,
        total: (Number(price) - (Number(itemDiscount) || 0)) * qty * (1 + (Number(itemTax) || 0) / 100)
      });
    }

    const inventoryLogs = [];
    const lowStockNotifications = [];
    for (const [productId, qty] of quantityByProduct) {
      const product = productsById.get(productId);
      const stockIndex = product.warehouseStock.findIndex(
        (stock) => stock.warehouse.toString() === String(warehouseId)
      );
      const available = stockIndex === -1 ? 0 : product.warehouseStock[stockIndex].quantity;

      if (stockIndex === -1 || available < qty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for product "${product.name}" in selected warehouse. Available: ${available}`
        });
      }

      const prevStock = available;
      product.warehouseStock[stockIndex].quantity -= qty;
      const newStock = product.warehouseStock[stockIndex].quantity;
      product.stockQuantity = product.warehouseStock.reduce((total, stock) => total + stock.quantity, 0);

      inventoryLogs.push({
        product: product._id,
        warehouse: warehouseId,
        type: 'Stock Out',
        quantity: -qty,
        previousStock: prevStock,
        newStock,
        referenceId: invoiceNumber,
        notes: `POS Sale: ${invoiceNumber}`,
        createdBy: req.user ? req.user.id : null
      });

      if (product.stockQuantity <= product.alertQuantity) {
        lowStockNotifications.push({
          message: `Low Stock Alert: Product "${product.name}" (${product.code}) has stock of ${product.stockQuantity}`,
          type: 'Low Stock'
        });
      }
    }

    await Promise.all(products.map((product) => product.save()));
    await Promise.all([
      inventoryLogs.length ? InventoryLog.insertMany(inventoryLogs) : Promise.resolve(),
      lowStockNotifications.length ? Notification.insertMany(lowStockNotifications) : Promise.resolve()
    ]);

    const totalBill = Number(grandTotal);
    const paidInput = Math.max(0, Number(amountPaid) || 0);
    const effectivePaid = Math.min(paidInput, totalBill);
    const dueAmount = Math.max(0, Number((totalBill - effectivePaid).toFixed(2)));
    const paymentStatus = dueAmount <= 0 ? 'Paid' : (effectivePaid > 0 ? 'Partial' : 'Unpaid');

    const initialPaymentHistory = effectivePaid > 0
      ? [{
          amount: effectivePaid,
          paymentMethod: paymentMethod === 'Unpaid' ? 'Cash' : paymentMethod,
          paymentDate: saleDate,
          paymentTime: saleTime,
          date: saleTimestamp,
          notes: paymentStatus === 'Partial' ? 'Initial partial payment at checkout' : 'Full payment at checkout',
          recordedBy: req.user ? req.user.id : null
        }]
      : [];

    // 2. Adjust Customer outstanding balance if it was a credit sale or partial payment
    const diff = totalBill - paidInput;
    if (diff > 0 && customer.name !== 'Walk-in Customer') {
      customer.balance += diff;
      await customer.save();
    } else if (diff < 0 && customer.name !== 'Walk-in Customer') {
      // Customer paid extra (credited to their balance)
      customer.balance += diff; // adding a negative value
      await customer.save();
    }

    // 3. Create Sale Document
    const sale = new Sale({
      invoiceNumber,
      customer: customerId,
      warehouse: warehouseId,
      items: processedItems,
      subTotal: Number(subTotal),
      tax: Number(tax) || 0,
      discount: Number(discount) || 0,
      grandTotal: totalBill,
      paymentMethod,
      paymentStatus,
      paymentDetails: paymentDetails || { cash: 0, upi: 0, card: 0 },
      amountPaid: effectivePaid,
      dueAmount,
      paymentHistory: initialPaymentHistory,
      changeReturned: Number(changeReturned) || 0,
      createdBy: req.user ? req.user.id : null,
      saleDate,
      saleTime,
      saleMonth,
      saleYear,
      description: description || '',
      date: saleTimestamp
    });

    await sale.save();

    // Trigger Notification for Sales
    const saleNotif = new Notification({
      message: `POS Sale Completed: Invoice ${invoiceNumber} total of ₹${grandTotal}`,
      type: 'Sale'
    });
    await saleNotif.save();

    await logAction(
      req.user ? req.user.id : null,
      req.user ? req.user.username : 'Cashier',
      'POS Sale',
      `Invoice ${invoiceNumber}`,
      `POS checkout invoice: ₹${grandTotal}`
    );

    // Return populated sale receipt details
    const populatedSale = await Sale.findById(sale._id)
      .populate('customer')
      .populate('warehouse')
      .populate('items.product', 'name code barcodeValue unit color');

    res.status(201).json({ success: true, data: populatedSale });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};
