import React, { useState, useEffect } from 'react';
import API from '../utils/api';
import { ShoppingBag, Eye, RefreshCw, X, Printer, CheckCircle, AlertTriangle, Trash2, ArrowLeft, Edit, Plus, FileDown, Wallet } from 'lucide-react';
import Modal from '../components/Modal';
import { formatIndianDate, formatIndianTime, getIndianDateInputValue } from '../utils/dateTime';

const Sales = () => {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ text: '', type: 'success' });

  // View state: 'list' or 'edit'
  const [view, setView] = useState('list');
  const [editSaleId, setEditSaleId] = useState(null);

  // Selection states for Excel export
  const [selectedSaleIds, setSelectedSaleIds] = useState([]);

  const handleSelectSale = (saleId) => {
    if (selectedSaleIds.includes(saleId)) {
      setSelectedSaleIds(selectedSaleIds.filter(id => id !== saleId));
    } else {
      setSelectedSaleIds([...selectedSaleIds, saleId]);
    }
  };

  const handleSelectAllSales = (filteredSalesList) => {
    const allFilteredIds = filteredSalesList.map(s => s._id);
    const isAllSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedSaleIds.includes(id));
    if (isAllSelected) {
      setSelectedSaleIds(selectedSaleIds.filter(id => !allFilteredIds.includes(id)));
    } else {
      const newSelection = Array.from(new Set([...selectedSaleIds, ...allFilteredIds]));
      setSelectedSaleIds(newSelection);
    }
  };

  const exportSalesToExcel = () => {
    const itemsToExport = sales.filter(s => selectedSaleIds.includes(s._id));
    if (itemsToExport.length === 0) {
      alert('Please select at least one sale invoice using the checkboxes to export.');
      return;
    }
    
    // Create Excel friendly CSV
    const headers = 'Product Code,Customer,Warehouse,Date,Time (AM/PM),Payment Method,Payment Status,Subtotal (₹),Tax (%),Discount (₹),Grand Total (₹),Amount Paid (₹),Due Amount (₹),Items\r\n';
    const rows = itemsToExport.map(s => {
      const customerName = s.customer?.name || 'Walk-in Customer';
      const warehouseName = s.warehouse?.name || 'N/A';
      const itemsList = s.items?.map(it => `${it.productName} (x${it.quantity})`).join('; ') || 'N/A';
      const productCodes = s.items?.map(it => it.productCode).join('; ') || 'N/A';
      const { due, status } = getSalePaymentInfo(s);
      return `"${productCodes}","${customerName.replace(/"/g, '""')}","${warehouseName.replace(/"/g, '""')}","${formatIndianDate(s.date)}","${formatIndianTime(s.date)}","${s.paymentMethod}","${status}",${s.subTotal},${s.tax},${s.discount},${s.grandTotal},${s.amountPaid},${due},"${itemsList.replace(/"/g, '""')}"`;
    }).join('\r\n');

    // UTF-8 BOM to prevent Excel encoding issues
    const BOM = '\uFEFF';
    const csvContent = BOM + headers + rows;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `deepali_creation_sales_${getIndianDateInputValue()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Dropdown options
  const [customers, setCustomers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);

  // Form states for Editing
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [saleItems, setSaleItems] = useState([]); // [{ productObj, price, quantity, tax, discount }]
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [payCash, setPayCash] = useState(0);
  const [payUpi, setPayUpi] = useState(0);
  const [payCard, setPayCard] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [taxRate, setTaxRate] = useState(0);
  const [saleDate, setSaleDate] = useState(getIndianDateInputValue());
  const [saleDescription, setSaleDescription] = useState('');

  // Item additions inside edit view
  const [tempProduct, setTempProduct] = useState('');
  const [tempPrice, setTempPrice] = useState('');
  const [tempQty, setTempQty] = useState('');

  // Detail Modal
  const [selectedSale, setSelectedSale] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  // Refund Modal
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundQuantities, setRefundQuantities] = useState({}); // { itemId: quantityToReturn }
  const [saleReturns, setSaleReturns] = useState([]);
  const [activeTab, setActiveTab] = useState('history'); // 'history', 'unpaid', or 'returns'
  const [showReturnDetailModal, setShowReturnDetailModal] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState(null);

  // Record Payment Modal (for Unpaid / Partial sales)
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentTargetSale, setPaymentTargetSale] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payModeInput, setPayModeInput] = useState('Cash');
  const [payDateInput, setPayDateInput] = useState(getIndianDateInputValue());
  const [payNotesInput, setPayNotesInput] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const getSalePaymentInfo = (sale) => {
    const total = Number(sale?.grandTotal || 0);
    const paid = Number(sale?.amountPaid || 0);
    const due = sale?.dueAmount !== undefined
      ? Math.max(0, Number(sale.dueAmount))
      : Math.max(0, Number((total - paid).toFixed(2)));
    const status = sale?.paymentStatus || (due <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Unpaid'));
    return { total, paid, due, status };
  };

  const unpaidSales = sales.filter((s) => getSalePaymentInfo(s).due > 0);
  const displayedSales = activeTab === 'unpaid' ? unpaidSales : sales;

  const handleOpenRecordPayment = (sale) => {
    const { due } = getSalePaymentInfo(sale);
    setPaymentTargetSale(sale);
    setPayAmountInput(due > 0 ? due.toFixed(2) : '');
    setPayModeInput('Cash');
    setPayDateInput(getIndianDateInputValue());
    setPayNotesInput('');
    setShowPaymentModal(true);
  };

  const handleSubmitSalePayment = async (e) => {
    e.preventDefault();
    if (!paymentTargetSale) return;
    const amount = Number(payAmountInput);
    if (!amount || amount <= 0) {
      showMsg('Please enter a valid payment amount', 'error');
      return;
    }

    try {
      setSubmittingPayment(true);
      const res = await API.post(`/sales/${paymentTargetSale._id}/payments`, {
        amount,
        paymentMethod: payModeInput,
        date: payDateInput,
        notes: payNotesInput
      });
      if (res.data.success) {
        const updated = res.data.data;
        setSales((prev) => prev.map((s) => (s._id === updated._id ? updated : s)));
        if (selectedSale && selectedSale._id === updated._id) {
          setSelectedSale(updated);
        }
        setShowPaymentModal(false);
        showMsg(`Payment of ₹${amount.toFixed(2)} recorded! Status: ${updated.paymentStatus}`);
      }
    } catch (err) {
      showMsg(err.response?.data?.message || err.message, 'error');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const showMsg = (text, type = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: 'success' }), 5000);
  };

  const fetchSalesData = async () => {
    try {
      setLoading(true);
      const [salesRes, returnsRes, custRes, whRes, prodRes] = await Promise.all([
        API.get('/sales'),
        API.get('/sales/returns'),
        API.get('/customers'),
        API.get('/warehouses'),
        API.get('/products')
      ]);
      if (salesRes.data.success) setSales(salesRes.data.data);
      if (returnsRes.data.success) setSaleReturns(returnsRes.data.data);
      if (custRes.data.success) setCustomers(custRes.data.data);
      if (whRes.data.success) setWarehouses(whRes.data.data);
      if (prodRes.data.success) setProducts(prodRes.data.data.filter(p => p.status === 'Active'));
    } catch (err) {
      showMsg(err.message, 'error');
    } finally {
      setView('list');
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSalesData();
  }, []);

  const handleOpenDetail = async (id) => {
    try {
      const res = await API.get(`/sales/${id}`);
      if (res.data.success) {
        setSelectedSale(res.data.data);
        setShowDetailModal(true);
      }
    } catch (err) {
      showMsg(err.message, 'error');
    }
  };

  const handleOpenRefund = (sale) => {
    setSelectedSale(sale);
    // Initialize quantities to 0
    const initialQtys = {};
    sale.items?.forEach(it => {
      const prodId = it.product?._id || it.product;
      initialQtys[prodId] = 0;
    });
    setRefundQuantities(initialQtys);
    setShowRefundModal(true);
  };

  const handleRefundQtyChange = (productId, val, max) => {
    const qty = Math.min(max, Math.max(0, Number(val)));
    setRefundQuantities(prev => ({
      ...prev,
      [productId]: qty
    }));
  };

  const handleSubmitRefund = async (e) => {
    e.preventDefault();

    // Compile items to return
    const returnedItems = Object.entries(refundQuantities)
      .map(([productId, quantity]) => ({ productId, quantity }))
      .filter(item => item.quantity > 0);

    if (returnedItems.length === 0) {
      showMsg('Please set return quantity for at least one item', 'error');
      return;
    }

    try {
      const res = await API.post('/sales/refund', {
        saleId: selectedSale._id,
        returnedItems
      });

      if (res.data.success) {
        showMsg(`Return processed! Refund amount: ₹${res.data.refundAmount}`);
        fetchSalesData();
        setShowRefundModal(false);
        setShowDetailModal(false);
      }
    } catch (err) {
      showMsg(err.message, 'error');
    }
  };

  const handleDeleteReturn = async (id) => {
    if (window.confirm('Are you sure you want to delete this customer return log? This will deduct the stock items from the warehouse and restore the customer balance.')) {
      try {
        const res = await API.delete(`/sales/returns/${id}`);
        if (res.data.success) {
          showMsg('Sales return record deleted successfully.');
          fetchSalesData();
        }
      } catch (err) {
        showMsg(err.message, 'error');
      }
    }
  };

  // Calculations for Edit form
  const editSubTotal = saleItems.reduce((acc, curr) => acc + (curr.price - curr.discount) * curr.quantity, 0);
  const editTaxAmount = ((editSubTotal - Number(discount || 0)) * Number(taxRate || 0)) / 100;
  const editGrandTotal = Math.max(0, editSubTotal + editTaxAmount - Number(discount || 0));

  const handleStartEdit = async (id) => {
    try {
      const res = await API.get(`/sales/${id}`);
      if (res.data.success) {
        const sale = res.data.data;
        setEditSaleId(sale._id);
        setSelectedCustomer(sale.customer?._id || sale.customer || '');
        setSelectedWarehouse(sale.warehouse?._id || sale.warehouse || '');
        setSaleItems(
          sale.items.map((it) => ({
            productObj: it.product,
            price: it.price,
            quantity: it.quantity,
            tax: it.tax || 0,
            discount: it.discount || 0,
            total: it.total
          }))
        );
        setPaymentMethod(sale.paymentMethod || 'Cash');
        setPayCash(sale.paymentDetails?.cash || 0);
        setPayUpi(sale.paymentDetails?.upi || 0);
        setPayCard(sale.paymentDetails?.card || 0);
        setAmountPaid(sale.amountPaid || 0);
        setDiscount(sale.discount || 0);
        setTaxRate(sale.tax || 0);
        setSaleDate(sale.date ? getIndianDateInputValue(sale.date) : getIndianDateInputValue());
        setSaleDescription(sale.description || '');
        setView('edit');
      }
    } catch (err) {
      showMsg(err.message, 'error');
    }
  };

  const handleAddSaleItem = () => {
    if (!tempProduct || !tempPrice || !tempQty) {
      showMsg('Please choose a product, selling price, and quantity', 'error');
      return;
    }

    const prod = products.find(p => p._id === tempProduct);
    if (!prod) return;

    const price = Number(tempPrice);
    const qty = Number(tempQty);
    
    // Check if item already added
    const existingIdx = saleItems.findIndex(it => (it.productObj?._id || it.productObj) === prod._id);
    if (existingIdx !== -1) {
      const updated = [...saleItems];
      updated[existingIdx].quantity += qty;
      updated[existingIdx].total = (updated[existingIdx].price - updated[existingIdx].discount) * updated[existingIdx].quantity;
      setSaleItems(updated);
    } else {
      setSaleItems(prev => [
        ...prev,
        {
          productObj: prod,
          price: price,
          quantity: qty,
          tax: 0,
          discount: 0,
          total: price * qty
        }
      ]);
    }

    // Reset selectors
    setTempProduct('');
    setTempPrice('');
    setTempQty('');
  };

  const handleRemoveSaleItem = (idx) => {
    setSaleItems(prev => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateSaleItem = (idx, field, value) => {
    const updated = [...saleItems];
    const val = Number(value);
    if (field === 'quantity') {
      updated[idx].quantity = Math.max(0, val);
    } else if (field === 'price') {
      updated[idx].price = Math.max(0, val);
    } else if (field === 'discount') {
      updated[idx].discount = Math.max(0, val);
    } else if (field === 'tax') {
      updated[idx].tax = Math.max(0, val);
    }
    updated[idx].total = (updated[idx].price - updated[idx].discount) * updated[idx].quantity * (1 + (updated[idx].tax || 0) / 100);
    setSaleItems(updated);
  };

  const resetEditForm = () => {
    setSaleItems([]);
    setDiscount(0);
    setTaxRate(0);
    setAmountPaid(0);
    setPayCash(0);
    setPayUpi(0);
    setPayCard(0);
    setSaleDate(getIndianDateInputValue());
    setSaleDescription('');
    setEditSaleId(null);
    setView('list');
  };

  const handleSaveEditedSale = async (e) => {
    e.preventDefault();
    if (!selectedCustomer || !selectedWarehouse || saleItems.length === 0) {
      showMsg('Please complete sale items, warehouse and customer', 'error');
      return;
    }

    // If Mixed payment, validate total
    let finalAmountPaid = Number(amountPaid);
    if (paymentMethod === 'Mixed') {
      const totalMixed = Number(payCash || 0) + Number(payUpi || 0) + Number(payCard || 0);
      if (Math.abs(totalMixed - editGrandTotal) > 0.01) {
        showMsg(`Mixed payment total (₹${totalMixed.toFixed(2)}) must equal Grand Total (₹${editGrandTotal.toFixed(2)})`, 'error');
        return;
      }
      finalAmountPaid = totalMixed;
    } else {
      finalAmountPaid = editGrandTotal;
    }

    const payload = {
      customerId: selectedCustomer,
      warehouseId: selectedWarehouse,
      items: saleItems.map(it => ({
        productId: it.productObj?._id || it.productObj,
        price: it.price,
        quantity: it.quantity,
        tax: it.tax || 0,
        discount: it.discount || 0
      })),
      subTotal: editSubTotal,
      tax: editTaxAmount,
      discount: Number(discount),
      grandTotal: editGrandTotal,
      paymentMethod,
      paymentDetails: paymentMethod === 'Mixed' ? { cash: Number(payCash), upi: Number(payUpi), card: Number(payCard) } : { cash: 0, upi: 0, card: 0 },
      amountPaid: finalAmountPaid,
      changeReturned: 0,
      description: saleDescription,
      date: saleDate
    };

    try {
      const res = await API.put(`/sales/${editSaleId}`, payload);
      if (res.data.success) {
        showMsg('Sales invoice updated successfully!');
        fetchSalesData();
        resetEditForm();
      }
    } catch (err) {
      showMsg(err.message, 'error');
    }
  };

  const printReceipt = () => {
    window.print();
  };

  const handleDeleteSale = async (id) => {
    if (window.confirm('Are you sure you want to delete this sale invoice? This will restore sold item stocks to the warehouse and adjust customer balance.')) {
      try {
        const res = await API.delete(`/sales/${id}`);
        if (res.data.success) {
          showMsg('Sale invoice deleted successfully.');
          fetchSalesData();
        }
      } catch (err) {
        showMsg(err.message, 'error');
      }
    }
  };

  return (
    <>
      <div className="p-6 space-y-6 fade-in font-sans no-print">
      
      {/* Toast Notice */}
      {msg.text && (
        <div className={`fixed bottom-4 right-4 px-4 py-3 rounded-xl shadow-lg z-50 flex items-center space-x-2 text-xs font-semibold ${
          msg.type === 'error' ? 'bg-red-500 text-white' : 'bg-primary-600 text-white'
        }`}>
          <span>{msg.text}</span>
        </div>
      )}

      {/* Header section */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">
            {view === 'edit' ? 'Edit Sales Invoice' : 'Sales & Invoices History'}
          </h1>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5">
            {view === 'edit'
              ? 'Modify invoice details, update items, adjust quantities, date or notes.'
              : 'Review customer transactions, prints receipts, and process refunds.'}
          </p>
        </div>
        {view === 'edit' ? (
          <div>
            <button
              onClick={resetEditForm}
              className="flex items-center space-x-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-300 px-4 py-2.5 rounded-xl font-semibold text-xs transition-all"
            >
              <ArrowLeft size={16} />
              <span>Back to History</span>
            </button>
          </div>
        ) : (
          <div>
            <button
              onClick={exportSalesToExcel}
              className="flex items-center space-x-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 px-4 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-sm"
              id="export-sales-btn"
            >
              <FileDown size={16} />
              <span>Excel Export ({selectedSaleIds.length})</span>
            </button>
          </div>
        )}
      </div>

      {view === 'list' ? (
        /* Sales Grid Table */
        <div className="space-y-4">
          {/* Tabs Bar */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('history')}
              className={`pb-2.5 px-4 -mb-px transition-colors ${
                activeTab === 'history'
                  ? 'border-b-2 border-primary-600 text-primary-600 dark:text-primary-400 font-bold'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              Sales Invoices
            </button>
            <button
              onClick={() => setActiveTab('unpaid')}
              className={`pb-2.5 px-4 -mb-px transition-colors flex items-center space-x-1.5 ${
                activeTab === 'unpaid'
                  ? 'border-b-2 border-amber-500 text-amber-500 font-bold'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <span>Unpaid / Partial</span>
              {unpaidSales.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500/20 text-amber-500 font-bold">
                  {unpaidSales.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('returns')}
              className={`pb-2.5 px-4 -mb-px transition-colors ${
                activeTab === 'returns'
                  ? 'border-b-2 border-primary-600 text-primary-600 dark:text-primary-400 font-bold'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              Customer Returns
            </button>
          </div>

          {activeTab === 'history' || activeTab === 'unpaid' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold text-xs">
                      <th className="px-6 py-3.5 text-center w-12">
                        <input
                          type="checkbox"
                          checked={displayedSales.length > 0 && displayedSales.every(s => selectedSaleIds.includes(s._id))}
                          onChange={() => handleSelectAllSales(displayedSales)}
                          className="w-4 h-4 rounded text-primary-600 border-slate-300 dark:border-slate-800 focus:ring-primary-500 cursor-pointer"
                        />
                      </th>
                      <th className="px-6 py-3.5">Product Code</th>
                      <th className="px-6 py-3.5">Customer</th>
                      <th className="px-6 py-3.5">Warehouse</th>
                      <th className="px-6 py-3.5">Products</th>
                      <th className="px-6 py-3.5">Date</th>
                      <th className="px-6 py-3.5 border-l border-slate-200 dark:border-slate-800">Time (AM/PM)</th>
                      <th className="px-6 py-3.5">Payment</th>
                      <th className="px-6 py-3.5 text-right">Bill / Paid / Due</th>
                      <th className="px-6 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300 text-xs">
                    {loading ? (
                      <tr>
                        <td colSpan="10" className="text-center py-12">
                          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                          <span>Loading sales log...</span>
                        </td>
                      </tr>
                    ) : displayedSales.length === 0 ? (
                      <tr>
                        <td colSpan="10" className="text-center py-12 text-slate-400">
                          {activeTab === 'unpaid'
                            ? 'All invoices are fully paid!'
                            : 'No sales invoice history recorded. Check out items on the POS page.'}
                        </td>
                      </tr>
                    ) : (
                      displayedSales.map((sale) => {
                        const { paid, due, status } = getSalePaymentInfo(sale);
                        const statusBadgeClass =
                          status === 'Paid'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : status === 'Partial'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-red-500/15 text-red-500';
                        return (
                        <tr key={sale._id} className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors ${selectedSaleIds.includes(sale._id) ? 'bg-primary-500/5 dark:bg-primary-950/10' : ''}`}>
                          <td className="px-6 py-3.5 text-center w-12">
                            <input
                              type="checkbox"
                              checked={selectedSaleIds.includes(sale._id)}
                              onChange={() => handleSelectSale(sale._id)}
                              className="w-4 h-4 rounded text-primary-600 border-slate-300 dark:border-slate-800 focus:ring-primary-500 cursor-pointer"
                            />
                          </td>
                          <td className="px-6 py-3.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200" title={sale.items?.map(it => it.productCode).join(', ')}>
                            {sale.items?.map(it => it.productCode).join(', ') || 'N/A'}
                          </td>
                          <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">{sale.customer?.name}</td>
                          <td className="px-6 py-3.5 text-slate-400">{sale.warehouse?.name}</td>
                          <td className="px-6 py-3.5 text-slate-650 dark:text-slate-350 max-w-[200px] truncate" title={sale.items?.map(it => `${it.productName} (x${it.quantity})`).join(', ')}>
                            {sale.items?.map(it => `${it.productName} (x${it.quantity})`).join(', ') || 'N/A'}
                          </td>
                          <td className="px-6 py-3.5">{formatIndianDate(sale.date)}</td>
                          <td className="px-6 py-3.5 border-l border-slate-200 dark:border-slate-800 whitespace-nowrap">{formatIndianTime(sale.date)}</td>
                          <td className="px-6 py-3.5">
                            <div className="flex flex-col items-start gap-1">
                              <span className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${statusBadgeClass}`}>
                                {status}
                              </span>
                              <span className="text-[10px] text-slate-400 uppercase font-semibold">
                                {sale.paymentMethod}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <div className="font-bold text-slate-850 dark:text-slate-100">
                              ₹{sale.grandTotal.toFixed(2)}
                            </div>
                            {due > 0 && (
                              <div className="text-[10px] space-y-0.5 mt-0.5">
                                <div className="text-emerald-500 font-semibold">Paid: ₹{paid.toFixed(2)}</div>
                                <div className="text-amber-500 font-bold">Due: ₹{due.toFixed(2)}</div>
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-right space-x-1 whitespace-nowrap">
                            {due > 0 && (
                              <button
                                onClick={() => handleOpenRecordPayment(sale)}
                                className="p-1.5 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition"
                                title="Record Payment"
                                id={`pay-invoice-${sale.invoiceNumber}`}
                              >
                                <Wallet size={15} />
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenDetail(sale._id)}
                              className="p-1.5 text-slate-400 hover:text-primary-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="View Details & Payment Dates"
                              id={`view-invoice-${sale.invoiceNumber}`}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => handleStartEdit(sale._id)}
                              className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="Edit Invoice"
                              id={`edit-invoice-${sale.invoiceNumber}`}
                            >
                              <Edit size={15} />
                            </button>
                            <button
                              onClick={() => handleOpenRefund(sale)}
                              className="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="Process Refund/Return"
                              id={`refund-invoice-${sale.invoiceNumber}`}
                            >
                              <RefreshCw size={15} />
                            </button>
                            <button
                              onClick={() => handleDeleteSale(sale._id)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="Delete Invoice"
                              id={`delete-invoice-${sale.invoiceNumber}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* VIEW 1.2: Customer Returns List */
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold text-xs">
                      <th className="px-6 py-3.5">Return Number</th>
                      <th className="px-6 py-3.5">Original Invoice</th>
                      <th className="px-6 py-3.5">Customer</th>
                      <th className="px-6 py-3.5">Warehouse</th>
                      <th className="px-6 py-3.5">Return Date</th>
                      <th className="px-6 py-3.5 text-right">Refund Total</th>
                      <th className="px-6 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300 text-xs">
                    {loading ? (
                      <tr>
                        <td colSpan="7" className="text-center py-12">
                          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                          <span>Loading returns history...</span>
                        </td>
                      </tr>
                    ) : saleReturns.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="text-center py-12 text-slate-400">
                          No customer return logs recorded.
                        </td>
                      </tr>
                    ) : (
                      saleReturns.map((r) => (
                        <tr key={r._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-6 py-3.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">{r.returnNumber}</td>
                          <td className="px-6 py-3.5 font-mono text-[11px] text-slate-500">{r.invoiceNumber}</td>
                          <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">{r.customer?.name}</td>
                          <td className="px-6 py-3.5">{r.warehouse?.name}</td>
                          <td className="px-6 py-3.5">{formatIndianDate(r.date)}</td>
                          <td className="px-6 py-3.5 text-right font-bold text-slate-850 dark:text-slate-100">
                            ₹{r.grandTotal.toFixed(2)}
                          </td>
                          <td className="px-6 py-3.5 text-right space-x-1">
                            <button
                              onClick={() => {
                                setSelectedReturn(r);
                                setShowReturnDetailModal(true);
                              }}
                              className="p-1.5 text-slate-400 hover:text-primary-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="View Return Details"
                              id={`view-return-${r.returnNumber}`}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => handleDeleteReturn(r._id)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                              title="Delete Return Log"
                              id={`delete-return-${r.returnNumber}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* EDIT SALES INVOICE FORM VIEW */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-sm space-y-6">
          <form onSubmit={handleSaveEditedSale} className="space-y-6">
            
            {/* Upper grid for customer, warehouse, date, description */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Customer</label>
                <select
                  value={selectedCustomer}
                  onChange={(e) => setSelectedCustomer(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-850 rounded-xl py-2.5 px-3 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-white"
                  required
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.mobile ? `(${c.mobile})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Warehouse Source</label>
                <select
                  value={selectedWarehouse}
                  onChange={(e) => setSelectedWarehouse(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-850 rounded-xl py-2.5 px-3 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-white"
                  required
                >
                  <option value="">Select Warehouse</option>
                  {warehouses.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Sale Date</label>
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-850 rounded-xl py-2 px-3 text-slate-800 dark:text-white focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Sale Description / Notes</label>
                <input
                  type="text"
                  value={saleDescription}
                  onChange={(e) => setSaleDescription(e.target.value)}
                  placeholder="Invoice notes, reason for edit..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-850 rounded-xl py-2 px-3 text-slate-800 dark:text-white focus:outline-none"
                />
              </div>
            </div>

            {/* Selector block to add items */}
            <div className="border border-slate-100 dark:border-slate-850 rounded-2xl p-4 bg-slate-50/50 dark:bg-slate-950/20 space-y-4">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">Add Product to Invoice</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs">
                <div className="space-y-1">
                  <span>Product</span>
                  <select
                    value={tempProduct}
                    onChange={(e) => {
                      setTempProduct(e.target.value);
                      const prod = products.find(p => p._id === e.target.value);
                      if (prod) {
                        setTempPrice(prod.sellingPrice || '');
                        setTempQty(1);
                      } else {
                        setTempPrice('');
                        setTempQty('');
                      }
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-1.5 px-2 focus:outline-none text-slate-800 dark:text-white"
                  >
                    <option value="">Choose product...</option>
                    {products.map((p) => {
                      const whStock = p.warehouseStock?.find(s => s.warehouse === selectedWarehouse);
                      const availableQty = whStock ? whStock.quantity : 0;
                      return (
                        <option key={p._id} value={p._id}>
                          {p.name} ({p.code} | Barcode: {p.barcodeValue || '-'}) [Stock: {availableQty}]
                        </option>
                      );
                    })}
                  </select>
                </div>
                
                <div className="space-y-1">
                  <span>Unit Price (₹)</span>
                  <input
                    type="number"
                    value={tempPrice}
                    onChange={(e) => setTempPrice(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-1.5 px-2 text-slate-800 dark:text-white focus:outline-none"
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1">
                  <span>Quantity</span>
                  <input
                    type="number"
                    value={tempQty}
                    onChange={(e) => setTempQty(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-1.5 px-2 text-slate-800 dark:text-white focus:outline-none"
                    placeholder="1"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAddSaleItem}
                  className="bg-primary-600 hover:bg-primary-500 text-white font-bold py-2 rounded-lg transition text-xs flex items-center justify-center space-x-1.5"
                >
                  <Plus size={14} />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            {/* Sale Items Table list */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">Invoice Items List</h3>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold">
                      <th className="px-4 py-2.5">Code</th>
                      <th className="px-4 py-2.5">Barcode</th>
                      <th className="px-4 py-2.5">Product Name</th>
                      <th className="px-4 py-2.5 text-center w-24">Unit Price (₹)</th>
                      <th className="px-4 py-2.5 text-center w-20">Quantity</th>
                      <th className="px-4 py-2.5 text-center w-24">Discount (₹)</th>
                      <th className="px-4 py-2.5 text-center w-20">Tax (%)</th>
                      <th className="px-4 py-2.5 text-right w-28">Total (₹)</th>
                      <th className="px-4 py-2.5 text-center w-12">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                    {saleItems.length === 0 ? (
                      <tr>
                        <td colSpan="9" className="text-center py-6 text-slate-400">
                          No products added to this invoice yet. Select a product above to add.
                        </td>
                      </tr>
                    ) : (
                      saleItems.map((item, idx) => {
                        const name = item.productObj?.name || item.productName || 'Deleted Product';
                        const code = item.productObj?.code || item.productCode || 'N/A';
                        const barcode = item.productObj?.barcodeValue || item.productBarcodeValue || item.product?.barcodeValue || '-';
                        return (
                          <tr key={idx} className="hover:bg-slate-50/20 dark:hover:bg-slate-800/10">
                            <td className="px-4 py-2.5 font-mono text-[11px]">{code}</td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{barcode}</td>
                            <td className="px-4 py-2.5">
                              <span className="font-semibold text-slate-800 dark:text-slate-100 block">{name}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="number"
                                value={item.price}
                                onChange={(e) => handleUpdateSaleItem(idx, 'price', e.target.value)}
                                className="w-20 bg-slate-50 dark:bg-slate-950 border dark:border-slate-800 rounded py-1 px-1.5 text-center font-semibold text-slate-800 dark:text-white"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => handleUpdateSaleItem(idx, 'quantity', e.target.value)}
                                className="w-16 bg-slate-50 dark:bg-slate-950 border dark:border-slate-800 rounded py-1 px-1.5 text-center font-bold text-slate-800 dark:text-white"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="number"
                                value={item.discount}
                                onChange={(e) => handleUpdateSaleItem(idx, 'discount', e.target.value)}
                                className="w-20 bg-slate-50 dark:bg-slate-950 border dark:border-slate-800 rounded py-1 px-1.5 text-center text-slate-800 dark:text-white"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="number"
                                value={item.tax}
                                onChange={(e) => handleUpdateSaleItem(idx, 'tax', e.target.value)}
                                className="w-16 bg-slate-50 dark:bg-slate-950 border dark:border-slate-800 rounded py-1 px-1.5 text-center text-slate-800 dark:text-white"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-slate-900 dark:text-white">
                              ₹{(item.total || 0).toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveSaleItem(idx)}
                                className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded transition"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Calculations & Payment Block */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start pt-4 border-t dark:border-slate-800">
              {/* Payment Details */}
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Payment Mode</label>
                  <div className="grid grid-cols-4 gap-2">
                    {['Cash', 'UPI', 'Card', 'Mixed'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPaymentMethod(mode)}
                        className={`py-2.5 rounded-xl border font-bold text-center transition ${
                          paymentMethod === mode
                            ? 'bg-primary-600 border-primary-600 text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === 'Mixed' && (
                  <div className="bg-slate-50 dark:bg-slate-950/50 p-4 rounded-2xl border dark:border-slate-850 space-y-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Distribute Payment Amounts</p>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <span>Cash (₹)</span>
                        <input
                          type="number"
                          value={payCash || ''}
                          onChange={(e) => setPayCash(Number(e.target.value))}
                          className="w-full bg-white dark:bg-slate-900 border rounded-lg py-1.5 px-2 text-center text-slate-800 dark:text-white focus:outline-none"
                          placeholder="0"
                        />
                      </div>
                      <div className="space-y-1">
                        <span>UPI (₹)</span>
                        <input
                          type="number"
                          value={payUpi || ''}
                          onChange={(e) => setPayUpi(Number(e.target.value))}
                          className="w-full bg-white dark:bg-slate-900 border rounded-lg py-1.5 px-2 text-center text-slate-800 dark:text-white focus:outline-none"
                          placeholder="0"
                        />
                      </div>
                      <div className="space-y-1">
                        <span>Card (₹)</span>
                        <input
                          type="number"
                          value={payCard || ''}
                          onChange={(e) => setPayCard(Number(e.target.value))}
                          className="w-full bg-white dark:bg-slate-900 border rounded-lg py-1.5 px-2 text-center text-slate-800 dark:text-white focus:outline-none"
                          placeholder="0"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Totals Summary */}
              <div className="bg-slate-50 dark:bg-slate-950/45 p-4 border rounded-2xl dark:border-slate-855 space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span>General Sale Tax Rate (%)</span>
                  <input
                    type="number"
                    value={taxRate || ''}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="w-20 bg-white dark:bg-slate-900 border rounded-lg py-1 px-2 text-center font-semibold text-slate-800 dark:text-white focus:outline-none"
                    placeholder="10"
                  />
                </div>
                <div className="flex justify-between items-center">
                  <span>Overall Bill Discount (₹)</span>
                  <input
                    type="number"
                    value={discount || ''}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-20 bg-white dark:bg-slate-900 border rounded-lg py-1 px-2 text-center font-semibold text-slate-800 dark:text-white focus:outline-none"
                    placeholder="0"
                  />
                </div>

                <hr className="dark:border-slate-800" />

                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Subtotal:</span>
                    <span>₹{editSubTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">GST ({taxRate}%):</span>
                    <span>₹{editTaxAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Discount Applied:</span>
                    <span className="text-red-500 font-semibold">-₹{Number(discount || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t dark:border-slate-800 pt-2 font-bold text-sm">
                    <span className="text-slate-800 dark:text-white">Grand Total:</span>
                    <span className="text-primary-600 dark:text-primary-400 text-base">₹{editGrandTotal.toFixed(2)}</span>
                  </div>
                </div>

                <div className="flex justify-end pt-3 space-x-2">
                  <button
                    type="button"
                    onClick={resetEditForm}
                    className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-350 px-5 py-2.5 rounded-xl font-bold transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="bg-primary-600 hover:bg-primary-500 text-white px-6 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95"
                    id="update-invoice-submit-btn"
                  >
                    Update Invoice
                  </button>
                </div>
              </div>
            </div>

          </form>
        </div>
      )}

      {/* DETAIL MODAL */}
      <Modal
        isOpen={showDetailModal && !!selectedSale}
        onClose={() => setShowDetailModal(false)}
        title="Invoice Details"
        subtitle={`Invoice #${selectedSale?.invoiceNumber || ''}`}
        maxWidth="max-w-lg"
        showDefaultFooter={false}
        cancelLabel="Close"
      >
        {selectedSale && (
          <div className="space-y-4">
            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-3.5 border-b pb-3 dark:border-slate-800 text-slate-500">
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Invoice Number</span>
                <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 text-sm">{selectedSale.invoiceNumber}</span>
              </div>
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Sale Date</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{formatIndianDate(selectedSale.date)}</span>
              </div>
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Sale Time (AM/PM)</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{formatIndianTime(selectedSale.date)}</span>
              </div>
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Customer</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedSale.customer?.name} ({selectedSale.customer?.mobile})</span>
              </div>
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Warehouse Source</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedSale.warehouse?.name}</span>
              </div>
            </div>

            {selectedSale.description && (
              <div>
                <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Sale Description / Notes</span>
                <span className="font-semibold text-slate-850 dark:text-slate-200">{selectedSale.description}</span>
              </div>
            )}

            {/* Items List */}
            <div className="space-y-2">
              <p className="font-bold text-[10px] uppercase text-slate-450 tracking-wider">Purchased Items</p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-xl overflow-hidden bg-slate-50/20 dark:bg-slate-950/40 p-2">
                {selectedSale.items?.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{item.productName || item.product?.name || 'Deleted Product'}</p>
                      <span className="text-[10px] text-slate-400 font-mono">Code: {item.productCode || item.product?.code || 'N/A'} | Barcode: {item.productBarcodeValue || item.product?.barcodeValue || 'N/A'} | Tax: {item.tax}%</span>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-slate-800 dark:text-slate-250">{item.quantity} units</p>
                      <span className="text-[10px] text-slate-500 font-mono">₹{item.price.toFixed(2)} ea</span>
                      <p className="font-extrabold text-slate-900 dark:text-white mt-0.5">₹{item.total.toFixed(2)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t pt-3 dark:border-slate-800 space-y-2 text-sm">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span>₹{selectedSale.subTotal?.toFixed(2) || '0.00'}</span>
              </div>
              {selectedSale.tax > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Tax ({selectedSale.tax}%)</span>
                  <span>₹{((selectedSale.subTotal * selectedSale.tax) / 100).toFixed(2)}</span>
                </div>
              )}
              {selectedSale.discount > 0 && (
                <div className="flex justify-between text-red-500 font-semibold">
                  <span>Discount</span>
                  <span>-₹{selectedSale.discount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base text-slate-900 dark:text-white">
                <span>Grand Total:</span>
                <span className="text-primary-600 dark:text-primary-400">₹{selectedSale.grandTotal.toFixed(2)}</span>
              </div>
              {(() => {
                const { paid, due, status } = getSalePaymentInfo(selectedSale);
                return (
                  <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400 font-semibold">Payment Status</span>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        status === 'Paid'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : status === 'Partial'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-red-500/15 text-red-500'
                      }`}>
                        {status}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-500 font-semibold">
                      <span>Total Paid</span>
                      <span>₹{paid.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-amber-500 font-bold">
                      <span>Remaining Due</span>
                      <span>₹{due.toFixed(2)}</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Payment Installments / Dates Record */}
            <div className="space-y-2">
              <p className="font-bold text-[10px] uppercase text-slate-450 tracking-wider">Payment Dates Record</p>
              {selectedSale.paymentHistory && selectedSale.paymentHistory.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-xl overflow-hidden bg-slate-50/20 dark:bg-slate-950/40 px-3 py-1 text-xs">
                  {selectedSale.paymentHistory.map((p, idx) => (
                    <div key={idx} className="py-2 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatIndianDate(p.date)} · {formatIndianTime(p.date)}
                        </p>
                        <span className="text-[10px] text-slate-400">
                          Mode: {p.paymentMethod}{p.notes ? ` · ${p.notes}` : ''}
                        </span>
                      </div>
                      <span className="font-bold text-emerald-500">+₹{Number(p.amount).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  {getSalePaymentInfo(selectedSale).paid > 0
                    ? `Paid ₹${getSalePaymentInfo(selectedSale).paid.toFixed(2)} on ${formatIndianDate(selectedSale.date)} via ${selectedSale.paymentMethod}`
                    : 'No payments recorded yet (Unpaid).'}
                </p>
              )}
            </div>

            <div className="flex justify-end space-x-2 border-t pt-3 dark:border-slate-800">
              {getSalePaymentInfo(selectedSale).due > 0 && (
                <button
                  onClick={() => handleOpenRecordPayment(selectedSale)}
                  className="bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5"
                >
                  <Wallet size={14} />
                  <span>Record Payment</span>
                </button>
              )}
              <button
                onClick={() => setShowDetailModal(false)}
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-650 dark:text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
              <button
                onClick={printReceipt}
                className="bg-primary-600 hover:bg-primary-500 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5"
                id="invoice-print-btn"
              >
                <Printer size={14} />
                <span>Print receipt</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* RECORD PAYMENT MODAL */}
      <Modal
        isOpen={showPaymentModal && !!paymentTargetSale}
        onClose={() => setShowPaymentModal(false)}
        title="Record Customer Payment"
        subtitle={paymentTargetSale ? `Invoice #${paymentTargetSale.invoiceNumber} · ${paymentTargetSale.customer?.name || ''}` : ''}
        maxWidth="max-w-md"
        showDefaultFooter={false}
      >
        {paymentTargetSale && (() => {
          const { total, paid, due } = getSalePaymentInfo(paymentTargetSale);
          return (
            <form onSubmit={handleSubmitSalePayment} className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 block">Bill Total</span>
                  <span className="font-bold text-white text-sm">₹{total.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Paid</span>
                  <span className="font-bold text-emerald-500 text-sm">₹{paid.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Remaining Due</span>
                  <span className="font-bold text-amber-500 text-sm">₹{due.toFixed(2)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payDateInput}
                    onChange={(e) => setPayDateInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200 focus:outline-none focus:border-primary-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Payment Mode</label>
                  <select
                    value={payModeInput}
                    onChange={(e) => setPayModeInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200 focus:outline-none focus:border-primary-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Amount Received (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={due}
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 px-3 text-sm font-bold text-white focus:outline-none focus:border-primary-500"
                  placeholder={`Max ₹${due.toFixed(2)}`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Notes (Optional)</label>
                <input
                  type="text"
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-slate-200 focus:outline-none focus:border-primary-500"
                  placeholder="e.g. Half payment / Final settlement"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayment}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold"
                >
                  {submittingPayment ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* REFUND / RETURNS MODAL */}
      {showRefundModal && selectedSale && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2.5 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">Process Refund / Return</h3>
              <button onClick={() => setShowRefundModal(false)} className="text-slate-400 hover:text-slate-200">
                <X size={20} />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950/30 p-3.5 border rounded-2xl flex items-start space-x-2.5 text-xs">
              <AlertTriangle className="text-amber-500 shrink-0 mt-0.5" />
              <p className="text-slate-500 leading-normal">
                Refunding decrements sales total. Returned stock is automatically credited back to **{selectedSale.warehouse?.name}**.
              </p>
            </div>

            <form onSubmit={handleSubmitRefund} className="space-y-4 text-xs font-sans">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-xl overflow-hidden bg-slate-50/20 dark:bg-slate-950/40 p-2">
                {selectedSale.items?.map((item) => {
                  const prodId = item.product?._id || item.product;
                  const prodCode = item.productCode || item.product?.code || 'deleted';
                  return (
                    <div key={prodId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{item.productName || item.product?.name || 'Deleted Product'}</p>
                        <span className="text-[10px] text-slate-400 block font-mono">Code: {item.productCode || item.product?.code || 'N/A'} | Barcode: {item.productBarcodeValue || item.product?.barcodeValue || 'N/A'} | Bought: {item.quantity} | Total: ₹{item.total.toFixed(2)}</span>
                      </div>
                      
                      {/* Return input fields */}
                      <div className="flex items-center space-x-2 shrink-0">
                        <span>Return Qty:</span>
                        <input
                          type="number"
                          min="0"
                          max={item.quantity}
                          value={refundQuantities[prodId] || 0}
                          onChange={(e) => handleRefundQtyChange(prodId, e.target.value, item.quantity)}
                          className="w-16 bg-white dark:bg-slate-900 border rounded py-1 text-center font-bold"
                          id={`return-input-p-${prodCode}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end space-x-2 border-t pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRefundModal(false)}
                  className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-650 dark:text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-primary-600 hover:bg-primary-500 text-white px-5 py-2 rounded-xl text-xs font-bold"
                  id="submit-refund-btn"
                >
                  Confirm refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      </div>

      {/* PRINT-ONLY AREA: invoice detail printing */}
      {selectedSale && (
        <div className="hidden print-area">
          <div className="p-6 bg-white text-black font-mono text-[12px] max-w-[3in] mx-auto space-y-3 leading-relaxed">
            <div className="text-center space-y-1">
              <h2 className="font-extrabold text-base tracking-widest uppercase">Deepali Creation</h2>
              <p className="text-[10px] leading-tight">Deepali creation I-14 new supermarket near bedi gate jamnagar, 361001</p>
            </div>
             <div className="border-t border-b border-black py-1.5 space-y-1 text-[10px]">
               <div>Invoice: <span className="font-bold">{selectedSale.invoiceNumber}</span></div>
               <div>Date: {formatIndianDate(selectedSale.date)}</div>
               <div>Time (AM/PM): {formatIndianTime(selectedSale.date)}</div>
               <div>Customer: {selectedSale.customer?.name} ({selectedSale.customer?.mobile || 'N/A'})</div>
               <div>Warehouse: {selectedSale.warehouse?.name}</div>
               {selectedSale.description && <div>Notes: {selectedSale.description}</div>}
             </div>
            <table className="w-full text-left text-[11px] border-b border-black pb-2">
              <thead>
                <tr className="border-b border-black font-bold">
                  <th className="pb-1">Item</th>
                  <th className="pb-1 text-center">Qty</th>
                  <th className="pb-1 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {selectedSale.items?.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-1">{item.product?.name}</td>
                    <td className="py-1 text-center">{item.quantity}</td>
                    <td className="py-1 text-right">₹{item.total.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="space-y-1 text-right text-[11px]">
              <div>Subtotal: ₹{selectedSale.subTotal.toFixed(2)}</div>
              {selectedSale.tax > 0 && <div>Tax ({selectedSale.tax}%): ₹{((selectedSale.subTotal * selectedSale.tax)/100).toFixed(2)}</div>}
              {selectedSale.discount > 0 && <div className="font-semibold text-black">Discount: -₹{selectedSale.discount.toFixed(2)}</div>}
              <div className="font-extrabold text-sm border-t border-dashed border-black pt-1">
                Grand Total: ₹{selectedSale.grandTotal.toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER RETURN DETAIL MODAL */}
      {showReturnDetailModal && selectedReturn && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2.5 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">Customer Return Details</h3>
              <button onClick={() => setShowReturnDetailModal(false)} className="text-slate-400 hover:text-slate-200">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 text-xs font-sans">
              <div className="grid grid-cols-2 gap-3.5 border-b pb-3 dark:border-slate-800 text-slate-500">
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Return Number</span>
                  <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 text-sm">{selectedReturn.returnNumber}</span>
                </div>
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Return Date</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{new Date(selectedReturn.date).toLocaleDateString('en-GB')}</span>
                </div>
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Original Invoice</span>
                  <span className="font-semibold font-mono text-slate-850 dark:text-slate-200">{selectedReturn.invoiceNumber}</span>
                </div>
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Customer</span>
                  <span className="font-bold text-slate-900 dark:text-white">{selectedReturn.customer?.name}</span>
                </div>
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Warehouse</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedReturn.warehouse?.name}</span>
                </div>
                <div>
                  <span className="block font-bold uppercase text-[9px] tracking-wide text-slate-450">Refund Amount</span>
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-450 text-sm">₹{selectedReturn.grandTotal.toFixed(2)}</span>
                </div>
              </div>

              {/* Returned Items List */}
              <div className="space-y-2">
                <p className="font-bold text-[10px] uppercase text-slate-450 tracking-wider">Returned Items</p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-xl bg-slate-50/20 dark:bg-slate-950/40 p-2 max-h-[220px] overflow-y-auto pr-1">
                  {selectedReturn.items?.map((item, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{item.name || 'Deleted Product'}</p>
                        <span className="text-[10px] text-slate-400 font-mono">Code: {item.code || 'N/A'}</span>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-850 dark:text-slate-250">{item.quantity} units</p>
                        <span className="text-[10px] text-slate-500 font-mono">₹{item.price.toFixed(2)} ea</span>
                        <p className="font-extrabold text-slate-900 dark:text-white mt-0.5">₹{item.total.toFixed(2)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-2 border-t pt-3 dark:border-slate-800">
              <button
                onClick={() => setShowReturnDetailModal(false)}
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-650 dark:text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Sales;
