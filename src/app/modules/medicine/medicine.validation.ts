import { z } from 'zod';
import { MedicineCatalogType, MedicineOrderStatus, MedicinePaymentMethod } from '@prisma/client';

const medicineFields = {
  name: z.string().trim().min(2),
  genericName: z.string().trim().min(2),
  brand: z.string().trim().min(1),
  category: z.string().trim().min(2),
  description: z.string().trim().min(5),
  dosageForm: z.string().trim().min(2),
  strength: z.string().trim().min(1),
  manufacturer: z.string().trim().min(2),
  price: z.coerce.number().positive(),
  stock: z.coerce.number().int().min(0),
  requiresPrescription: z.boolean(),
};

export const medicineCreateSchema = z.object(medicineFields);
export const medicineUpdateSchema = z.object({
  name: medicineFields.name.optional(),
  genericName: medicineFields.genericName.optional(),
  brand: medicineFields.brand.optional(),
  category: medicineFields.category.optional(),
  description: medicineFields.description.optional(),
  dosageForm: medicineFields.dosageForm.optional(),
  strength: medicineFields.strength.optional(),
  manufacturer: medicineFields.manufacturer.optional(),
  price: medicineFields.price.optional(),
  stock: medicineFields.stock.optional(),
  requiresPrescription: medicineFields.requiresPrescription.optional(),
  isActive: z.boolean().optional(),
});

export const medicineCatalogOptionSchema = z.object({
  type: z.nativeEnum(MedicineCatalogType),
  value: z.string().trim().min(2).max(120),
});

const optionalQueryText = z.string().trim().max(120).optional();
const optionalQueryBoolean = z.enum(['true', 'false']).optional();
const optionalQueryPrice = z.preprocess(
  (value) => (value === '' || value === undefined ? undefined : value),
  z.coerce.number().min(0).optional()
);

export const medicineQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    name: optionalQueryText,
    category: optionalQueryText,
    genericName: optionalQueryText,
    brand: optionalQueryText,
    manufacturer: optionalQueryText,
    dosageForm: optionalQueryText,
    strength: optionalQueryText,
    prescription: optionalQueryBoolean,
    inStock: optionalQueryBoolean,
    minPrice: optionalQueryPrice,
    maxPrice: optionalQueryPrice,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    sortBy: z.enum(['name', 'price', 'createdAt']).default('name'),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { message: 'Minimum price cannot be greater than maximum price.' }
  );

export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        medicineId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1)
    .max(30),
  paymentMethod: z.nativeEnum(MedicinePaymentMethod),
  deliveryAddress: z.string().trim().min(10).max(500),
  contactNumber: z.string().trim().min(7).max(32),
});

export const orderStatusSchema = z.object({
  status: z.nativeEnum(MedicineOrderStatus),
  rejectionReason: z.string().trim().max(500).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
});

export const stockUpdateSchema = z.object({
  stock: z.number().int().min(0),
});
