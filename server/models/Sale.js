const mongoose = require('mongoose');

const SaleSchema = new mongoose.Schema({
  invoiceNumber: {
    type: String,
    required: true,
    unique: true
  },
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: [true, 'Please select a customer']
  },
  warehouse: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Warehouse',
    required: [true, 'Please select a warehouse']
  },
  items: [
    {
      product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Product',
        required: true
      },
      productName: {
        type: String,
        required: true
      },
      productCode: {
        type: String,
        required: true
      },
      price: {
        type: Number,
        required: true
      },
      quantity: {
        type: Number,
        required: true
      },
      tax: {
        type: Number,
        default: 0
      },
      discount: {
        type: Number,
        default: 0
      },
      total: {
        type: Number,
        required: true
      }
    }
  ],
  subTotal: {
    type: Number,
    required: true
  },
  tax: {
    type: Number,
    default: 0
  },
  discount: {
    type: Number,
    default: 0
  },
  grandTotal: {
    type: Number,
    required: true
  },
  paymentMethod: {
    type: String,
    enum: ['Cash', 'UPI', 'Card', 'Mixed', 'Unpaid'],
    default: 'Cash'
  },
  paymentStatus: {
    type: String,
    enum: ['Paid', 'Partial', 'Unpaid'],
    default: 'Paid'
  },
  paymentDetails: {
    cash: { type: Number, default: 0 },
    upi: { type: Number, default: 0 },
    card: { type: Number, default: 0 }
  },
  amountPaid: {
    type: Number,
    required: true
  },
  dueAmount: {
    type: Number,
    default: 0
  },
  paymentHistory: [
    {
      amount: { type: Number, required: true },
      paymentMethod: {
        type: String,
        enum: ['Cash', 'UPI', 'Card', 'Mixed'],
        default: 'Cash'
      },
      paymentDate: { type: String, required: true },
      paymentTime: { type: String, required: true },
      date: { type: Date, default: Date.now },
      notes: { type: String, default: '' },
      recordedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
      }
    }
  ],
  changeReturned: {
    type: Number,
    default: 0
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  saleDate: {
    type: String,
    required: true
  },
  saleTime: {
    type: String,
    required: true
  },
  saleMonth: {
    type: String,
    required: true
  },
  saleYear: {
    type: Number,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  date: {
    type: Date,
    default: Date.now
  }
});

SaleSchema.index({ date: -1 });
SaleSchema.index({ customer: 1 });
SaleSchema.index({ warehouse: 1 });

module.exports = mongoose.model('Sale', SaleSchema);
