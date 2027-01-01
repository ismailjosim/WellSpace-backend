import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/testEnv';
import { prisma } from '../src/app/config/prisma.config';
import { ReviewService } from '../src/app/modules/review/review.service';

describe('Public Reviews (GET /review without doctorId)', () => {
  it('returns recent public reviews across doctors when doctorId is omitted', async () => {
    const prismaAny = prisma as unknown as Record<string, Record<string, unknown>>;
    const origFindMany = prismaAny.review.findMany;
    const origCount = prismaAny.review.count;
    const origAggregate = prismaAny.review.aggregate;

    let capturedWhere: unknown;

    prismaAny.review.findMany = async (args: { where?: unknown }) => {
      capturedWhere = args?.where;
      return [
        {
          id: 'rev-1',
          rating: 5,
          comment: 'Very clear explanation and helpful prescription.',
          createdAt: new Date('2026-12-01T10:00:00.000Z'),
          patient: { name: 'Rahim Uddin', profilePhoto: null },
          doctor: { id: 'doc-1', name: 'Dr. Karim', designation: 'Cardiologist' },
        },
      ];
    };
    prismaAny.review.count = async () => 1;
    prismaAny.review.aggregate = async () => ({ _avg: { rating: 5 } });

    try {
      const result = await ReviewService.getReviewsByDoctorFromDB(undefined, {
        limit: 6,
      });
      assert.deepEqual(capturedWhere, {});
      assert.equal(result.data.length, 1);
      assert.equal(result.meta.total, 1);
      assert.equal(result.meta.averageRating, 5);
    } finally {
      prismaAny.review.findMany = origFindMany;
      prismaAny.review.count = origCount;
      prismaAny.review.aggregate = origAggregate;
    }
  });
});
