import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CompanyConfig, Customer, Product, Transaction } from '../types';

interface DashboardPdfInput {
  companyConfig?: CompanyConfig;
  transactions: Transaction[];
  products: Product[];
  customers: Customer[];
}

export function exportDashboardPdf({
  companyConfig,
  transactions,
  products,
  customers,
}: DashboardPdfInput): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const companyName = companyConfig?.name || 'SIGE-PYME Panamá';
  const companyRuc = companyConfig?.ruc ? `RUC: ${companyConfig.ruc}` : '';
  const companyPhone = companyConfig?.phone ? `Tel: ${companyConfig.phone}` : '';
  const companyAddress = companyConfig?.address || '';

  const now = new Date();
  const dateLabel = now.toLocaleDateString('es-PA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('es-PA', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top Header Band
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(companyName, margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const subHeaderParts = [companyRuc, companyPhone].filter(Boolean).join('  |  ');
  if (subHeaderParts) {
    doc.text(subHeaderParts, margin, 20.5);
  }
  if (companyAddress) {
    const wrappedAddr = doc.splitTextToSize(companyAddress, pageWidth - margin * 2 - 60);
    doc.text(wrappedAddr.slice(0, 2), margin, 26);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('RESUMEN DE OPERACIONES', pageWidth - margin, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Generado: ${dateLabel}`, pageWidth - margin, 20.5, { align: 'right' });
  doc.text(`Hora: ${timeLabel}`, pageWidth - margin, 25.5, { align: 'right' });

  // KPI Metrics Summary
  const totalSales = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
  const criticalProducts = products.filter(p => p.stock <= p.minStock);

  let cursorY = 44;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Indicadores Clave', margin, cursorY);
  cursorY += 4;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [30, 41, 59],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontSize: 9.5,
      cellPadding: 3.5,
    },
    head: [['Ventas Registradas', 'Facturas Emitidas', 'Existencias Totales', 'Alertas Críticas', 'Clientes']],
    body: [[
      `$${totalSales.toFixed(2)}`,
      String(transactions.length),
      `${totalUnits} u. (${products.length} SKU)`,
      String(criticalProducts.length),
      String(customers.length),
    ]],
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 20) + 10;

  // Critical Stock Alerts Section
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Alertas de Inventario (Stock Crítico)', margin, cursorY);
  cursorY += 4;

  if (criticalProducts.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('No hay productos con stock por debajo del mínimo configurado.', margin, cursorY + 4);
    cursorY += 12;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: {
        fillColor: [220, 38, 38],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8.5,
        textColor: [30, 41, 59],
      },
      head: [['SKU', 'Producto', 'Categoría', 'Stock Actual', 'Mínimo', 'Proveedor']],
      body: criticalProducts.map(p => [
        p.code,
        p.name,
        p.category,
        `${p.stock} u.`,
        `${p.minStock} u.`,
        p.supplier,
      ]),
    });
    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 24) + 10;
  }

  // Recent Transactions Section
  if (cursorY > pageHeight - 45) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Transacciones Recientes', margin, cursorY);
  cursorY += 4;

  if (transactions.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('No se han registrado ventas en este turno.', margin, cursorY + 4);
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: {
        fillColor: [37, 99, 235],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8.5,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        4: { halign: 'right', fontStyle: 'bold' },
      },
      head: [['Factura N°', 'Cliente', 'Fecha y Hora', 'Método', 'Monto', 'Estado']],
      body: transactions.map(tx => [
        tx.id,
        tx.customerName,
        tx.date,
        tx.paymentMethod,
        `$${tx.amount.toFixed(2)}`,
        tx.status || 'Completado',
      ]),
    });
  }

  // Page numbers on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SIGE-PYME · ${companyName}`,
      margin,
      pageHeight - 8
    );
    doc.text(
      `Página ${i} de ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  const fileDate = now.toISOString().slice(0, 10);
  const fileName = `SIGE-PYME-Resumen-${fileDate}.pdf`;
  doc.save(fileName);
  return fileName;
}
