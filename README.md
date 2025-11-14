# Dynamic Pricing Optimizer v1

**Gappy Platform - Internal Pricing Analytics & Recommendation Tool**
手数料率の分析と最適化ツール

---

## Overview

The Dynamic Pricing Optimizer is an internal analytics and decision-support tool for Gappy's pre-seed/PoC stage. It helps analyze how different commission rates affect:

- **Booking Rate / Conversion** (予約率)
- **Commission Revenue** (Gappy's収益)
- **Supplier Behavior** (離脱リスク・継続度)

### Purpose

This v1 implementation provides:

- **Analysis** of historical booking data by commission rate bands
- **Recommendations** for optimal commission ranges per segment
- **Insights** into supplier health and churn risk
- **Decision support** for PoC experiments and contract negotiations

**Important:** This is a read-only analysis tool. It does NOT automatically change pricing in production.

---

## Architecture

This is a **TypeScript monorepo** with the following structure:

```
Dynamic-Pricing-Optimizer-t25/
├── packages/
│   ├── core/                    # Business logic & algorithms
│   │   └── pricingOptimizer.ts  # Commission band classification & recommendations
│   ├── db/                      # Database access layer
│   │   ├── prisma/
│   │   │   └── schema.prisma    # Data models (Activity, Reservation, EventLog, Supplier)
│   │   └── pricingOptimizer.ts  # Query & aggregation functions
│   └── ui/                      # Reusable UI components
│       └── src/components/      # Card, Badge, Table components
└── apps/
    └── admin/                   # Admin dashboard (Next.js)
        └── app/
            ├── api/pricing-optimizer/summary/
            │   └── route.ts     # REST API endpoint
            └── (insight)/pricing-optimizer/
                └── page.tsx     # Main UI page
```

---

## Key Features

### 1. Commission Band Classification

Activities are analyzed across 5 commission bands:

- **< 10%**
- **10–14.9%**
- **15–19.9%**
- **20–24.9%**
- **25%+**

### 2. Segment-Based Analysis

Data is grouped by:

- **Activity Category** (e.g., FOOD, WALK, NIGHTLIFE, CULTURE)
- **Price Level** (< ¥3,000 | ¥3,000–¥5,999 | ¥6,000–¥9,999 | ¥10,000+)
- **Partner/Channel** (optional filter)

### 3. Metrics Computed per Segment/Band

- **Impressions** - ACTIVITY_VIEW events
- **Booking Intent Rate** - % of views that create booking intents
- **Booking Rate** - % of views that convert to confirmed bookings
- **Revenue per 1,000 Views** - Commission earned per 1k impressions
- **Supplier Churn Rate** - % of suppliers that became inactive

### 4. Recommendation Algorithm

For each segment, the system:

1. Filters bands with **sufficient data volume** (≥ 500 impressions by default)
2. Identifies **baseline churn rate** (minimum across bands)
3. Scores each band based on:
   - Revenue efficiency (normalized revenue per 1k views)
   - Churn penalty (if churn exceeds baseline + 10%)
4. Selects the **highest-scoring band** as the recommendation

### 5. Risk Flags

The system identifies potential issues:

- **HIGH_CHURN_AT_HIGH_BANDS** - Elevated churn at 20%+ commissions
- **LOW_DATA_VOLUME** - Insufficient data for confident recommendation
- **NO_REVENUE_DATA** - No bookings recorded in segment

---

## Installation & Setup

### Prerequisites

- Node.js 18+ and npm/yarn
- PostgreSQL database
- Environment variables:
  - `DATABASE_URL` - PostgreSQL connection string

### Install Dependencies

```bash
npm install
```

### Database Setup

```bash
# Generate Prisma client
cd packages/db
npm run generate

# Push schema to database (development)
npm run db:push

# Or run migrations (production)
npm run db:migrate
```

### Run Development Server

```bash
# From root directory
npm run dev

# Or from admin app
cd apps/admin
npm run dev
```

The admin dashboard will be available at `http://localhost:3000`.

---

## Usage

### Accessing the Tool

Navigate to:

```
http://localhost:3000/(insight)/pricing-optimizer
```

### Using the Interface

1. **Set Date Range** - Default is last 90 days (max 180 days)

2. **Apply Filters** (optional):
   - Activity Category (FOOD, WALK, NIGHTLIFE, etc.)
   - Partner ID

3. **Click "Analyze"** - Fetches and processes data

4. **Review Results**:
   - Summary statistics (total segments, impressions, bookings, avg booking rate)
   - Segment cards with recommended commission bands
   - Detailed metrics for each band (click "Show Details")
   - Risk insights summary

### Interpreting Recommendations

For each segment, the tool shows:

- **Recommended Band** - The optimal commission range based on data
- **Key Metrics** - Impressions, booking rate, revenue per 1k views, churn rate
- **Rationale** - Plain-English explanation of why this band is recommended
- **Risk Flags** - Any warnings or data quality issues

Example rationale:

> "Commission band 15–19.9% appears optimal for this segment. It achieves ¥1,234 revenue per 1,000 views with a 2.45% booking rate. Supplier churn rate (5.2%) is within acceptable range."

---

## API Reference

### GET `/api/pricing-optimizer/summary`

Returns commission band analysis and recommendations.

**Query Parameters:**

- `from` (required) - Start date in ISO format (YYYY-MM-DD)
- `to` (required) - End date in ISO format (YYYY-MM-DD)
- `activityCategory` (optional) - Filter by category
- `partnerId` (optional) - Filter by partner

**Example Request:**

```
GET /api/pricing-optimizer/summary?from=2025-10-01&to=2025-10-31&activityCategory=FOOD
```

**Response:**

```json
{
  "period": {
    "from": "2025-10-01T00:00:00.000Z",
    "to": "2025-10-31T23:59:59.999Z"
  },
  "filters": {
    "activityCategory": "FOOD"
  },
  "segments": [
    {
      "segment": {
        "activityCategory": "FOOD",
        "priceBucket": "P3000_5999",
        "partnerId": null
      },
      "bands": [
        {
          "band": "P15_19_9",
          "impressions": 12500,
          "bookingIntentRate": 0.08,
          "bookingRate": 0.0245,
          "revenuePer1kViews": 1234.56,
          "supplierChurnRate": 0.052
        }
        // ... other bands
      ],
      "recommendation": {
        "segment": { ... },
        "recommendedBand": "P15_19_9",
        "rationale": "Commission band 15–19.9% appears optimal...",
        "riskFlags": []
      }
    }
    // ... other segments
  ],
  "summary": {
    "totalSegments": 12,
    "totalImpressions": 234567,
    "totalBookings": 5678,
    "averageBookingRate": 0.0242
  }
}
```

---

## Core Module Reference

### `packages/core/pricingOptimizer.ts`

**Key Functions:**

- `getCommissionBandId(rate: number): CommissionBandId`
  Classify a commission rate (0–1) into a band

- `getPriceBucket(priceJpy: number): PriceLevelBucket`
  Classify a price into a bucket

- `deriveBandMetrics(stats: CommissionBandStats[]): CommissionBandDerivedMetrics[]`
  Compute derived metrics from raw statistics

- `recommendPricingForSegment(segment, bandMetrics, params): PricingRecommendation`
  Generate recommendation for a segment

**Key Types:**

- `CommissionBandId` - Band identifier
- `PricingSegmentKey` - Segment grouping key
- `CommissionBandStats` - Raw statistics per band
- `CommissionBandDerivedMetrics` - Computed metrics
- `PricingRecommendation` - Recommendation output

---

## Database Schema

### Core Models

**Activity**
- Represents experiences/things-to-do
- Fields: category, basePriceJpy, isActive, supplierId

**Reservation**
- Confirmed bookings with commission data
- Fields: grossAmountJpy, commissionRatePct, commissionJpy, status

**EventLog**
- User behavior tracking (views, intents, bookings)
- Fields: eventType, activityId, partnerId, sessionId

**Supplier**
- Activity providers/hosts
- Fields: isActive, deactivatedAt, deactivationReason

---

## Configuration

### Recommendation Parameters

Default values in `/apps/admin/app/api/pricing-optimizer/summary/route.ts`:

```typescript
const DEFAULT_RECOMMENDATION_PARAMS = {
  minImpressionsThreshold: 500,  // Minimum views required per band
  maxAllowedChurnDelta: 0.1,     // Max 10% higher churn than baseline
};
```

Adjust these to be more/less conservative.

### Date Range Limits

Maximum analysis period: **180 days**
This limit is enforced in the API to ensure good performance.

---

## Extending the Tool

### Adding New Commission Bands

Edit `packages/core/pricingOptimizer.ts`:

```typescript
export const COMMISSION_BANDS: CommissionBand[] = [
  // Add new band definition
  { id: "P25_29_9", minRate: 0.25, maxRate: 0.30, label: "25–29.9%" },
  // ...
];
```

Update `CommissionBandId` type accordingly.

### Adding New Price Buckets

Edit `getPriceBucket()` function in core module.

### Custom Recommendation Logic

Modify `recommendPricingForSegment()` to implement different scoring algorithms.

---

## Data Requirements

### Minimum Data for Analysis

- **500+ impressions per commission band** for reliable recommendations
- **Multiple bookings** across different commission rates
- **Time series data** (ideally 30+ days) for supplier churn detection

### Data Quality

The tool automatically flags:

- Low data volume (< 500 impressions)
- Zero revenue bands
- Missing funnel data (falls back to booking counts only)

---

## Limitations & Assumptions

1. **Supplier Churn Detection**
   Uses `Supplier.deactivatedAt` within period +30 days buffer.
   If timestamps unavailable, uses `Activity.isActive` as proxy (less accurate).

2. **No Statistical Significance Testing**
   v1 uses simple heuristics. Results should be validated with domain knowledge.

3. **Read-Only Analysis**
   Tool does NOT modify live pricing. All changes must be manual.

4. **Correlation vs Causation**
   High/low performance at a commission band may be due to confounding factors
   (e.g., specific suppliers, seasonality, etc.)

5. **Point-in-Time Analysis**
   Recommendations are based on historical data and may not reflect
   current market conditions or future trends.

---

## Best Practices

### For Business Users

1. **Review recommendations with context**
   Consider market conditions, supplier relationships, strategic goals

2. **Start with high-volume segments**
   More data = more reliable recommendations

3. **Monitor supplier churn actively**
   High churn is an early warning sign, even if revenue is good

4. **Run analyses regularly**
   Monthly or quarterly to track trends over time

5. **Validate with PoC experiments**
   Test recommended bands with small supplier subset before rolling out

### For Developers

1. **Keep logic transparent**
   All algorithms should be easy to explain to non-technical stakeholders

2. **Log data quality issues**
   Add flags for missing data, anomalies, etc.

3. **Avoid premature optimization**
   v1 focuses on clarity over ML complexity

4. **Document assumptions**
   Inline comments in EN + JP for key business logic

---

## Roadmap (Future Versions)

### v2 Potential Features

- **Time-series trending** - Show how metrics change over time
- **Confidence intervals** - Statistical significance testing
- **Segment comparison** - Side-by-side segment benchmarking
- **Export to CSV** - Download data for further analysis
- **Automated alerts** - Notify when churn spikes in a segment
- **Supplier-level drill-down** - Analyze individual suppliers
- **Multi-variate testing** - A/B test commission changes
- **Predictive modeling** - Forecast revenue at different rates

---

## Support & Contribution

### Reporting Issues

For bugs or feature requests, contact the Gappy engineering team or create an issue in the repository.

### Code Standards

- TypeScript strict mode enabled
- All functions must have TSDoc comments
- Business logic comments in EN + JP
- Follow existing code style and patterns

---

## License

Internal tool for Gappy Platform. Not for external distribution.

---

## Authors

**Task T25: PMF Tools / Pricing – Dynamic Pricing Optimizer v1**
Implemented: 2025-11

Built with:
- TypeScript
- Next.js 14
- Prisma ORM
- Tailwind CSS
- React 18

---

## Quick Start Checklist

- [ ] Set up PostgreSQL database
- [ ] Configure `DATABASE_URL` environment variable
- [ ] Run `npm install` in root directory
- [ ] Generate Prisma client: `cd packages/db && npm run generate`
- [ ] Push schema to DB: `npm run db:push`
- [ ] Start dev server: `npm run dev`
- [ ] Navigate to `http://localhost:3000/(insight)/pricing-optimizer`
- [ ] Load sample data (if available)
- [ ] Run first analysis with default date range
- [ ] Review recommendations and understand rationale
- [ ] Experiment with filters (category, partner, date range)

---

**Happy Optimizing! 最適化を楽しんでください！**
