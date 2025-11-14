/**
 * Dynamic Pricing Optimizer v1 - Admin API
 * GET /api/pricing-optimizer/summary
 *
 * Returns commission band analysis and recommendations for specified period
 * 指定期間の手数料バンド分析と推奨を返す
 */

import { NextRequest, NextResponse } from "next/server";
import {
  computeSegmentPricingAnalysis,
  PricingAnalysisQuery,
} from "@gappy/db/pricingOptimizer";
import {
  PricingSegmentKey,
  CommissionBandDerivedMetrics,
  PricingRecommendation,
  recommendPricingForSegment,
  RecommendationParams,
} from "@gappy/core/pricingOptimizer";

// ============================================================
// Response Type
// ============================================================

interface PricingOptimizerSummaryResponse {
  period: {
    from: string; // ISO date string
    to: string;   // ISO date string
  };
  filters: {
    activityCategory?: string;
    partnerId?: string;
  };
  segments: Array<{
    segment: PricingSegmentKey;
    bands: CommissionBandDerivedMetrics[];
    recommendation: PricingRecommendation;
  }>;
  summary: {
    totalSegments: number;
    totalImpressions: number;
    totalBookings: number;
    averageBookingRate: number;
  };
}

// ============================================================
// Default Recommendation Parameters
// デフォルト推奨パラメータ
// ============================================================

const DEFAULT_RECOMMENDATION_PARAMS: RecommendationParams = {
  minImpressionsThreshold: 500,  // Require at least 500 views per band
  maxAllowedChurnDelta: 0.1,     // Allow up to 10% higher churn than baseline
};

// ============================================================
// API Handler
// ============================================================

/**
 * GET /api/pricing-optimizer/summary
 *
 * Query Parameters:
 * - from: ISO date string (required) - Start date for analysis
 * - to: ISO date string (required) - End date for analysis
 * - activityCategory: string (optional) - Filter by activity category
 * - partnerId: string (optional) - Filter by partner/channel
 *
 * Example:
 * /api/pricing-optimizer/summary?from=2025-10-01&to=2025-10-31&activityCategory=FOOD
 */
export async function GET(request: NextRequest) {
  try {
    // Parse and validate query parameters
    // クエリパラメータの解析と検証
    const searchParams = request.nextUrl.searchParams;

    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const activityCategory = searchParams.get("activityCategory") || undefined;
    const partnerId = searchParams.get("partnerId") || undefined;

    // Validate required date parameters
    // 必須の日付パラメータを検証
    if (!fromParam || !toParam) {
      return NextResponse.json(
        {
          error: "Missing required parameters",
          message: "Both 'from' and 'to' date parameters are required",
          example: "/api/pricing-optimizer/summary?from=2025-10-01&to=2025-10-31",
        },
        { status: 400 }
      );
    }

    // Parse dates
    // 日付を解析
    const from = new Date(fromParam);
    const to = new Date(toParam);

    // Validate date parsing
    // 日付解析を検証
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      return NextResponse.json(
        {
          error: "Invalid date format",
          message: "Dates must be in ISO 8601 format (YYYY-MM-DD)",
          example: "from=2025-10-01&to=2025-10-31",
        },
        { status: 400 }
      );
    }

    // Validate date range
    // 日付範囲を検証
    if (from > to) {
      return NextResponse.json(
        {
          error: "Invalid date range",
          message: "'from' date must be before or equal to 'to' date",
        },
        { status: 400 }
      );
    }

    // Check for excessively large date range (> 180 days)
    // 過度に大きな日付範囲をチェック（> 180日）
    const daysDiff = Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff > 180) {
      return NextResponse.json(
        {
          error: "Date range too large",
          message: "Analysis period cannot exceed 180 days. Please use a smaller range for better performance.",
          requestedDays: daysDiff,
          maxDays: 180,
        },
        { status: 400 }
      );
    }

    // Build query parameters
    // クエリパラメータを構築
    const queryParams: PricingAnalysisQuery = {
      from,
      to,
      activityCategory,
      partnerId,
    };

    // Fetch segment analyses from database
    // データベースからセグメント分析を取得
    const segmentAnalyses = await computeSegmentPricingAnalysis(queryParams);

    // Generate recommendations for each segment
    // 各セグメントの推奨を生成
    const segments = segmentAnalyses.map((analysis) => {
      const recommendation = recommendPricingForSegment(
        analysis.segment,
        analysis.bands,
        DEFAULT_RECOMMENDATION_PARAMS
      );

      return {
        segment: analysis.segment,
        bands: analysis.bands,
        recommendation,
      };
    });

    // Compute summary statistics
    // サマリー統計を計算
    const totalSegments = segments.length;
    const totalImpressions = segments.reduce(
      (sum, s) => sum + s.bands.reduce((bandSum, b) => bandSum + b.impressions, 0),
      0
    );
    const totalBookings = segments.reduce(
      (sum, s) => sum + s.bands.reduce((bandSum, b) => bandSum + (b.impressions * b.bookingRate), 0),
      0
    );
    const averageBookingRate = totalImpressions > 0
      ? totalBookings / totalImpressions
      : 0;

    // Build response
    // レスポンスを構築
    const response: PricingOptimizerSummaryResponse = {
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
      filters: {
        activityCategory,
        partnerId,
      },
      segments,
      summary: {
        totalSegments,
        totalImpressions,
        totalBookings: Math.round(totalBookings),
        averageBookingRate,
      },
    };

    return NextResponse.json(response, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=300", // Cache for 5 minutes
      },
    });

  } catch (error) {
    console.error("Error in pricing-optimizer/summary API:", error);

    // Handle database connection errors
    // データベース接続エラーを処理
    if (error instanceof Error && error.message.includes("prisma")) {
      return NextResponse.json(
        {
          error: "Database error",
          message: "Failed to connect to database. Please check your database configuration.",
        },
        { status: 503 }
      );
    }

    // Generic error response
    // 一般的なエラーレスポンス
    return NextResponse.json(
      {
        error: "Internal server error",
        message: error instanceof Error ? error.message : "An unexpected error occurred",
      },
      { status: 500 }
    );
  }
}

/**
 * OPTIONS handler for CORS preflight
 * CORS プリフライト用の OPTIONS ハンドラ
 */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}
