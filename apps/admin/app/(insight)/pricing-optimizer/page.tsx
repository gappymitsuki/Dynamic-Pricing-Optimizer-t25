/**
 * Dynamic Pricing Optimizer v1 - Admin UI
 *
 * Internal pricing analytics & recommendation tool
 * 手数料率ごとの予約パフォーマンスとサプライヤー健全性を分析
 *
 * This page provides:
 * - Commission band analysis by segment
 * - Booking performance metrics
 * - Supplier health indicators
 * - Data-driven pricing recommendations
 */

"use client";

import React, { useState, useEffect } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@gappy/ui";
import {
  CommissionBandId,
  CommissionBandDerivedMetrics,
  PricingRecommendation,
  PricingSegmentKey,
  getCommissionBand,
  formatSegmentKey,
  getCommissionBandColor,
} from "@gappy/core/pricingOptimizer";

// ============================================================
// Types
// ============================================================

interface SegmentAnalysis {
  segment: PricingSegmentKey;
  bands: CommissionBandDerivedMetrics[];
  recommendation: PricingRecommendation;
}

interface ApiResponse {
  period: {
    from: string;
    to: string;
  };
  filters: {
    activityCategory?: string;
    partnerId?: string;
  };
  segments: SegmentAnalysis[];
  summary: {
    totalSegments: number;
    totalImpressions: number;
    totalBookings: number;
    averageBookingRate: number;
  };
}

// ============================================================
// Helper Functions
// ============================================================

/**
 * Format number with thousands separator
 * 千の位の区切りで数値をフォーマット
 */
function formatNumber(num: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(num));
}

/**
 * Format percentage with 2 decimal places
 * パーセンテージを小数点2桁でフォーマット
 */
function formatPercent(rate: number): string {
  return (rate * 100).toFixed(2) + "%";
}

/**
 * Format currency (JPY)
 * 通貨（円）をフォーマット
 */
function formatCurrency(amount: number): string {
  return "¥" + formatNumber(amount);
}

/**
 * Get default date range (last 90 days)
 * デフォルトの日付範囲を取得（過去90日）
 */
function getDefaultDateRange(): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 90);

  return {
    from: from.toISOString().split("T")[0],
    to: to.toISOString().split("T")[0],
  };
}

// ============================================================
// Main Component
// ============================================================

export default function PricingOptimizerPage() {
  const defaultRange = getDefaultDateRange();

  // State
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);
  const [activityCategory, setActivityCategory] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSegments, setExpandedSegments] = useState<Set<string>>(new Set());

  // Fetch data on component mount and when filters change
  useEffect(() => {
    fetchData();
  }, []); // Only fetch once on mount, user clicks "Analyze" to refresh

  /**
   * Fetch pricing analysis data from API
   * APIから価格分析データを取得
   */
  async function fetchData() {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        from: dateFrom,
        to: dateTo,
      });

      if (activityCategory) {
        params.append("activityCategory", activityCategory);
      }

      if (partnerId) {
        params.append("partnerId", partnerId);
      }

      const response = await fetch(`/api/pricing-optimizer/summary?${params.toString()}`);

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Failed to fetch data");
      }

      const result: ApiResponse = await response.json();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  /**
   * Toggle segment expansion for band comparison table
   * バンド比較テーブルのセグメント展開を切り替え
   */
  function toggleSegment(segmentKey: string) {
    setExpandedSegments((prev) => {
      const next = new Set(prev);
      if (next.has(segmentKey)) {
        next.delete(segmentKey);
      } else {
        next.add(segmentKey);
      }
      return next;
    });
  }

  /**
   * Get segment unique key for expansion tracking
   */
  function getSegmentKey(segment: PricingSegmentKey): string {
    return `${segment.activityCategory}|${segment.priceBucket}|${segment.partnerId || "NULL"}`;
  }

  // ============================================================
  // Render
  // ============================================================

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">
            Dynamic Pricing Optimizer
          </h1>
          <p className="text-gray-600 mt-2">
            Analyze commission bands vs booking performance & supplier health
          </p>
          <p className="text-sm text-gray-500 mt-1">
            手数料率ごとの予約パフォーマンスとサプライヤー健全性を分析
          </p>
        </div>

        {/* Controls */}
        <Card className="mb-6">
          <CardContent className="py-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Date From */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  From Date
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              {/* Date To */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  To Date
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              {/* Activity Category */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Activity Category
                </label>
                <select
                  value={activityCategory}
                  onChange={(e) => setActivityCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">All Categories</option>
                  <option value="FOOD">Food</option>
                  <option value="WALK">Walking Tour</option>
                  <option value="NIGHTLIFE">Nightlife</option>
                  <option value="CULTURE">Culture</option>
                  <option value="ADVENTURE">Adventure</option>
                </select>
              </div>

              {/* Partner ID */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Partner ID (optional)
                </label>
                <input
                  type="text"
                  value={partnerId}
                  onChange={(e) => setPartnerId(e.target.value)}
                  placeholder="e.g., hotel-xyz-123"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            {/* Analyze Button */}
            <div className="mt-4">
              <button
                onClick={fetchData}
                disabled={loading}
                className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? "Analyzing..." : "Analyze"}
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Error State */}
        {error && (
          <Card className="mb-6 border-red-300 bg-red-50">
            <CardContent className="py-4">
              <div className="flex items-center">
                <div className="text-red-600 font-medium">Error:</div>
                <div className="ml-2 text-red-700">{error}</div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Loading State */}
        {loading && (
          <Card className="mb-6">
            <CardContent className="py-12 text-center">
              <div className="text-gray-600">Loading pricing analysis...</div>
            </CardContent>
          </Card>
        )}

        {/* Summary Stats */}
        {data && !loading && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Card>
              <CardContent className="py-4">
                <div className="text-sm text-gray-600">Total Segments</div>
                <div className="text-2xl font-bold text-gray-900 mt-1">
                  {data.summary.totalSegments}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="py-4">
                <div className="text-sm text-gray-600">Total Impressions</div>
                <div className="text-2xl font-bold text-gray-900 mt-1">
                  {formatNumber(data.summary.totalImpressions)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="py-4">
                <div className="text-sm text-gray-600">Total Bookings</div>
                <div className="text-2xl font-bold text-gray-900 mt-1">
                  {formatNumber(data.summary.totalBookings)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="py-4">
                <div className="text-sm text-gray-600">Avg Booking Rate</div>
                <div className="text-2xl font-bold text-gray-900 mt-1">
                  {formatPercent(data.summary.averageBookingRate)}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* No Data State */}
        {data && data.segments.length === 0 && !loading && (
          <Card>
            <CardContent className="py-12 text-center">
              <div className="text-gray-600">
                No data found for the selected period and filters.
              </div>
              <div className="text-sm text-gray-500 mt-2">
                Try adjusting your date range or removing filters.
              </div>
            </CardContent>
          </Card>
        )}

        {/* Segment Analysis Cards */}
        {data && data.segments.length > 0 && !loading && (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold text-gray-900">
              Segment Analysis & Recommendations
            </h2>

            {data.segments.map((segmentAnalysis) => {
              const segmentKey = getSegmentKey(segmentAnalysis.segment);
              const isExpanded = expandedSegments.has(segmentKey);
              const rec = segmentAnalysis.recommendation;
              const recommendedBandData = rec.recommendedBand
                ? segmentAnalysis.bands.find((b) => b.band === rec.recommendedBand)
                : null;

              return (
                <Card key={segmentKey}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div>
                        <CardTitle>
                          {formatSegmentKey(segmentAnalysis.segment)}
                        </CardTitle>
                        {rec.recommendedBand && (
                          <div className="mt-2">
                            <Badge variant="success" className="text-sm">
                              Recommended: {getCommissionBand(rec.recommendedBand).label}
                            </Badge>
                          </div>
                        )}
                        {!rec.recommendedBand && (
                          <div className="mt-2">
                            <Badge variant="warning" className="text-sm">
                              No Recommendation
                            </Badge>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => toggleSegment(segmentKey)}
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                      >
                        {isExpanded ? "Hide Details" : "Show Details"}
                      </button>
                    </div>
                  </CardHeader>

                  <CardContent>
                    {/* Recommendation Summary */}
                    {recommendedBandData && (
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4 p-4 bg-green-50 rounded-lg">
                        <div>
                          <div className="text-xs text-gray-600">Impressions</div>
                          <div className="text-lg font-semibold text-gray-900">
                            {formatNumber(recommendedBandData.impressions)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-gray-600">Booking Rate</div>
                          <div className="text-lg font-semibold text-gray-900">
                            {formatPercent(recommendedBandData.bookingRate)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-gray-600">Revenue per 1k Views</div>
                          <div className="text-lg font-semibold text-gray-900">
                            {formatCurrency(recommendedBandData.revenuePer1kViews)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-gray-600">Supplier Churn</div>
                          <div className="text-lg font-semibold text-gray-900">
                            {formatPercent(recommendedBandData.supplierChurnRate)}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Rationale */}
                    <div className="mb-4">
                      <div className="text-sm font-medium text-gray-700 mb-1">
                        Rationale:
                      </div>
                      <div className="text-sm text-gray-600">
                        {rec.rationale}
                      </div>
                    </div>

                    {/* Risk Flags */}
                    {rec.riskFlags.length > 0 && (
                      <div className="mb-4">
                        <div className="text-sm font-medium text-gray-700 mb-2">
                          Risk Flags:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {rec.riskFlags.map((flag, idx) => (
                            <Badge key={idx} variant="warning">
                              {flag.replace(/_/g, " ")}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Band Comparison Table (Expandable) */}
                    {isExpanded && (
                      <div className="mt-4 border-t pt-4">
                        <h4 className="text-sm font-medium text-gray-700 mb-3">
                          Commission Band Comparison
                        </h4>

                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Band</TableHead>
                              <TableHead>Impressions</TableHead>
                              <TableHead>Intent Rate</TableHead>
                              <TableHead>Booking Rate</TableHead>
                              <TableHead>Revenue/1k Views</TableHead>
                              <TableHead>Supplier Churn</TableHead>
                              <TableHead>Data Quality</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {segmentAnalysis.bands.map((band) => {
                              const isRecommended = band.band === rec.recommendedBand;
                              const bandInfo = getCommissionBand(band.band);

                              return (
                                <TableRow
                                  key={band.band}
                                  className={isRecommended ? "bg-green-50" : ""}
                                >
                                  <TableCell>
                                    <div className="flex items-center gap-2">
                                      <span className={`px-2 py-1 rounded text-xs font-medium border ${getCommissionBandColor(band.band)}`}>
                                        {bandInfo.label}
                                      </span>
                                      {isRecommended && (
                                        <Badge variant="success" className="text-xs">
                                          Recommended
                                        </Badge>
                                      )}
                                    </div>
                                  </TableCell>

                                  <TableCell className="text-gray-900">
                                    {formatNumber(band.impressions)}
                                  </TableCell>

                                  <TableCell className="text-gray-900">
                                    {formatPercent(band.bookingIntentRate)}
                                  </TableCell>

                                  <TableCell className="text-gray-900 font-medium">
                                    {formatPercent(band.bookingRate)}
                                  </TableCell>

                                  <TableCell className="text-gray-900 font-medium">
                                    {formatCurrency(band.revenuePer1kViews)}
                                  </TableCell>

                                  <TableCell>
                                    <span
                                      className={
                                        band.supplierChurnRate > 0.15
                                          ? "text-red-600 font-medium"
                                          : "text-gray-900"
                                      }
                                    >
                                      {formatPercent(band.supplierChurnRate)}
                                    </span>
                                  </TableCell>

                                  <TableCell>
                                    {band.impressions < 500 ? (
                                      <Badge variant="warning" className="text-xs">
                                        Low Volume
                                      </Badge>
                                    ) : (
                                      <Badge variant="success" className="text-xs">
                                        Good
                                      </Badge>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Risk Insights Section */}
        {data && data.segments.length > 0 && !loading && (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Overall Risk Insights</CardTitle>
              <CardDescription>
                Summary of pricing recommendations and risk factors
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* High Churn Segments */}
                <div>
                  <div className="text-sm font-medium text-gray-700 mb-2">
                    High Churn Warnings
                  </div>
                  <div className="text-3xl font-bold text-orange-600">
                    {
                      data.segments.filter((s) =>
                        s.recommendation.riskFlags.includes("HIGH_CHURN_AT_HIGH_BANDS")
                      ).length
                    }
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    segments show elevated churn at high commission bands
                  </div>
                </div>

                {/* Low Data Segments */}
                <div>
                  <div className="text-sm font-medium text-gray-700 mb-2">
                    Low Data Volume
                  </div>
                  <div className="text-3xl font-bold text-yellow-600">
                    {
                      data.segments.filter((s) =>
                        s.recommendation.riskFlags.includes("LOW_DATA_VOLUME")
                      ).length
                    }
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    segments need more data for confident recommendations
                  </div>
                </div>

                {/* Recommended Band Distribution */}
                <div>
                  <div className="text-sm font-medium text-gray-700 mb-2">
                    Most Common Recommendation
                  </div>
                  <div className="text-xl font-bold text-blue-600">
                    {(() => {
                      const bandCounts = new Map<CommissionBandId, number>();
                      data.segments.forEach((s) => {
                        if (s.recommendation.recommendedBand) {
                          const count = bandCounts.get(s.recommendation.recommendedBand) || 0;
                          bandCounts.set(s.recommendation.recommendedBand, count + 1);
                        }
                      });

                      let maxBand: CommissionBandId | null = null;
                      let maxCount = 0;
                      bandCounts.forEach((count, band) => {
                        if (count > maxCount) {
                          maxCount = count;
                          maxBand = band;
                        }
                      });

                      return maxBand
                        ? getCommissionBand(maxBand).label
                        : "N/A";
                    })()}
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    appears in most segment recommendations
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Footer Info */}
        <div className="mt-8 p-4 bg-blue-50 rounded-lg border border-blue-200">
          <div className="text-sm text-blue-900">
            <strong>Note:</strong> This is an internal analysis tool only.
            Recommendations are based on historical data and statistical heuristics.
            All pricing decisions should be reviewed by the business team before implementation.
            本ツールは内部分析専用です。推奨値は過去データと統計的ヒューリスティックに基づいています。
          </div>
        </div>
      </div>
    </div>
  );
}
