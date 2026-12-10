export type Money = number;
export type Role = "customer" | "staff" | "admin";
export type User = { id: string; email: string; displayName: string; roles: Role[] };
export type Category = { id: string; slug: string; name: string };
export type VariantOptions = { finish?: string; dial?: string; strap?: string; color?: string; size?: string };
export type Variant = {
  id: string;
  sku: string;
  name: string;
  options: VariantOptions;
  priceCents: Money;
  compareAtCents: Money | null;
  available: number;
  isActive: boolean;
};
export type Image = { url: string; alt: string; variantId: string | null };
export type ModelParams = { type: "watch" | "strap" | "case" | "leather"; [key: string]: unknown };
export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  kind: string;
  category: Category;
  fromPriceCents: Money;
  compareAtCents: Money | null;
  image: Image | null;
  ratingAvg: number;
  ratingCount: number;
  inStock: boolean;
};
export type ProductDetail = ProductCard & {
  description: string;
  specs: Record<string, string | number>;
  model: ModelParams;
  variants: Variant[];
  images: Image[];
};
export type CartLine = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  variantName: string;
  image: Image | null;
  unitPriceCents: Money;
  currentPriceCents: Money;
  quantity: number;
  available: number;
  lineTotalCents: Money;
};
export type Cart = { id: string; lines: CartLine[]; itemCount: number; subtotalCents: Money; freeShippingThresholdCents: number };
export type ShippingAddress = {
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone?: string;
};
export type Address = ShippingAddress & { id: string; label: string | null; isDefaultShipping: boolean };
export type AddressInput = ShippingAddress & { label?: string; isDefaultShipping?: boolean };
export type Preferences = { newsletter: boolean; newArrivals: boolean; reviewReminders: boolean };
export type Profile = User & { createdAt: string; preferences: Preferences; pendingEmail: string | null };
export type ShippingMethod = "standard" | "express";
export type OrderStatus = "pending_payment" | "paid" | "fulfilled" | "shipped" | "delivered" | "cancelled" | "expired";
export type OrderItem = {
  id: string;
  /** How many of this line can still be returned. */
  returnableQuantity: number;
  productSlug: string;
  productName: string;
  variantName: string;
  sku: string;
  image: Image | null;
  unitPriceCents: Money;
  quantity: number;
  lineTotalCents: Money;
};
export type OrderEvent = { status: OrderStatus; note: string | null; createdAt: string };
export type OrderSummary = { id: string; number: string; status: OrderStatus; totalCents: Money; itemCount: number; createdAt: string };
export type Order = OrderSummary & {
  email: string;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  shippingMethod: ShippingMethod;
  subtotalCents: Money;
  shippingCents: Money;
  taxCents: Money;
  events: OrderEvent[];
  reservationExpiresAt: string | null;
  paidAt: string | null;
  refundedCents: Money;
  shipment: Shipment | null;
  returns: { number: string; status: ReturnStatus }[];
  /** ISO time the return window closes; null when the order cannot be returned. */
  returnableUntil: string | null;
};
export type Page<T> = { items: T[]; nextCursor: string | null; total?: number };
export type CheckoutResponse = {
  orderId: string;
  number: string;
  accessToken: string;
  totalCents: Money;
  provider: "stripe" | "fake";
  clientSecret: string | null;
  publishableKey: string | null;
  reservationExpiresAt: string;
};
export type PaymentsConfig = { provider: "stripe" | "fake"; publishableKey: string | null };

export type FacetCount<T> = { value: T; count: number };
export type Facets = {
  materials: FacetCount<string>[];
  caseSizes: FacetCount<number>[];
  priceRange: { min: Money; max: Money };
};
export type ProductsPage = Page<ProductCard> & { total: number; facets?: Facets };
export type SortKey = "featured" | "newest" | "price_asc" | "price_desc" | "rating";
export type ListingFilters = {
  q: string;
  category: string;
  priceMin: number | null;
  priceMax: number | null;
  material: string[];
  caseSize: number[];
  inStock: boolean;
  sort: SortKey | null;
};

export type ReviewRating = 1 | 2 | 3 | 4 | 5;
export type Review = {
  id: string;
  rating: ReviewRating;
  title: string;
  body: string;
  authorName: string;
  createdAt: string;
  status?: "published" | "hidden";
  /** Client only: a review that has not been confirmed by the server yet. */
  pending?: boolean;
};
export type ReviewSort = "newest" | "rating_desc" | "rating_asc";
export type ReviewSummary = { avg: number; count: number; distribution: Record<"1" | "2" | "3" | "4" | "5", number> };
export type ReviewReason = "not_signed_in" | "not_verified_buyer" | "review_exists" | null;
export type ReviewsPage = Page<Review> & { summary: ReviewSummary; viewer: { canReview: boolean; reason: ReviewReason } };
export type NewReview = { rating: ReviewRating; title: string; body: string };

export type CollectionCard = { slug: string; title: string; dek: string; heroImage: Image | null; productCount: number };
export type Collection = CollectionCard & { story: string[]; products: ProductCard[] };
export type RelatedProducts = { sameCategory: ProductCard[]; fits: ProductCard[] };

export type ShipmentEventStatus = "label_created" | "in_transit" | "out_for_delivery" | "delivered" | "exception";
export type ShipmentEvent = { status: ShipmentEventStatus; location: string | null; note: string | null; occurredAt: string };
export type Carrier = "ups" | "fedex" | "usps" | "dhl";
export type Shipment = { carrier: Carrier; trackingNumber: string; trackingUrl: string; estimatedDelivery: string | null; events: ShipmentEvent[] };
export type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "cancelled";
export type ReturnReason = "changed_mind" | "wrong_size" | "not_as_described" | "damaged" | "other";
export type ReturnRequest = {
  id: string;
  number: string;
  orderNumber: string;
  status: ReturnStatus;
  reason: ReturnReason;
  note: string | null;
  resolutionNote: string | null;
  items: { orderItemId: string; productName: string; variantName: string; image: Image | null; quantity: number; unitPriceCents: Money }[];
  refundCents: Money;
  createdAt: string;
  updatedAt: string;
};
export type NewReturn = { reason: ReturnReason; note?: string; items: { orderItemId: string; quantity: number }[] };
