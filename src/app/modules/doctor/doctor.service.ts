import { prisma } from '@/config/prisma.config';
import { paginationHelper, type IOptions } from '@/utils/paginationHelper';
import { VerificationStatus, type Prisma } from '@prisma/client';
import type { JwtPayload } from 'jsonwebtoken';
import type { IDoctorUpdateInput } from './doctor.interface';
import AppError from '@/helpers/AppError';
import StatusCode from '@/utils/statusCode';
import { doctorSearchableFields } from './doctor.constant';
import openAIConfig from '../../config/openRouter.config';
import { envVars } from '@/config/env';
import { logAuditEvent } from '@/shared/auditService';

const PUBLIC_DOCTOR_SEARCHABLE_FIELDS = [
  'name',
  'qualification',
  'designation',
  'currentWorkingPlace',
] as const;

const PUBLIC_DOCTOR_FILTER_FIELDS = ['gender'] as const;

const sanitizePublicDoctor = <T extends Record<string, any>>(doctor: T) => ({
  id: doctor.id,
  name: doctor.name,
  profilePhoto: doctor.profilePhoto,
  experience: doctor.experience,
  gender: doctor.gender,
  appointmentFee: doctor.appointmentFee,
  qualification: doctor.qualification,
  currentWorkingPlace: doctor.currentWorkingPlace,
  averageRating: doctor.averageRating,
  designation: doctor.designation,
  verificationStatus: doctor.verificationStatus,
  doctorSpecialties: doctor.doctorSpecialties,
  ...(doctor.doctorSchedules !== undefined ? { doctorSchedules: doctor.doctorSchedules } : {}),
  ...(doctor.reviews !== undefined ? { reviews: doctor.reviews } : {}),
});

type DoctorForSuggestion = Prisma.DoctorGetPayload<{
  select: {
    id: true;
    name: true;
    profilePhoto: true;
    experience: true;
    gender: true;
    appointmentFee: true;
    qualification: true;
    currentWorkingPlace: true;
    averageRating: true;
    designation: true;
    verificationStatus: true;
    doctorSpecialties: {
      include: { specialties: true };
    };
  };
}>;

const symptomSpecialtyKeywords: Record<string, string[]> = {
  cardiology: [
    'chest',
    'heart',
    'pressure',
    'palpitation',
    'palpitations',
    'bp',
    'blood pressure',
    'breath',
  ],
  dermatology: ['skin', 'rash', 'itch', 'acne', 'eczema', 'allergy', 'hair', 'nail'],
  neurology: ['headache', 'migraine', 'seizure', 'dizzy', 'dizziness', 'numb', 'nerve', 'stroke'],
  orthopedics: ['bone', 'joint', 'back', 'knee', 'shoulder', 'fracture', 'sprain', 'pain'],
  pediatrics: ['child', 'baby', 'infant', 'kid', 'children', 'pediatric'],
  gynecology: ['pregnancy', 'period', 'menstrual', 'vaginal', 'uterus', 'ovary'],
  ent: ['ear', 'nose', 'throat', 'sinus', 'tonsil', 'hearing'],
  ophthalmology: ['eye', 'vision', 'blurred', 'red eye', 'sight'],
  gastroenterology: [
    'stomach',
    'abdominal',
    'vomit',
    'diarrhea',
    'constipation',
    'acid',
    'gastric',
  ],
  psychiatry: ['anxiety', 'depression', 'sleep', 'panic', 'stress', 'mental'],
  pulmonology: ['cough', 'asthma', 'lung', 'breathing', 'wheeze', 'shortness of breath'],
  endocrinology: ['diabetes', 'thyroid', 'hormone', 'sugar'],
  urology: ['urine', 'kidney', 'bladder', 'prostate', 'urinary'],
  dentistry: ['tooth', 'teeth', 'gum', 'dental', 'mouth'],
  medicine: ['fever', 'cold', 'flu', 'weakness', 'infection', 'general'],
};

const normalizeText = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');

const getDoctorSearchText = (doctor: DoctorForSuggestion) =>
  normalizeText(
    [
      doctor.name,
      doctor.designation,
      doctor.qualification,
      doctor.currentWorkingPlace,
      ...doctor.doctorSpecialties.map((item) => item.specialties.title),
    ].join(' ')
  );

const scoreDoctorForSymptoms = (doctor: DoctorForSuggestion, symptoms: string) => {
  const normalizedSymptoms = normalizeText(symptoms);
  const symptomWords = normalizedSymptoms.split(/\s+/).filter((word) => word.length > 2);
  const doctorText = getDoctorSearchText(doctor);

  let score = doctor.averageRating * 2 + doctor.experience * 0.4;

  for (const word of symptomWords) {
    if (doctorText.includes(word)) {
      score += 3;
    }
  }

  for (const [specialty, keywords] of Object.entries(symptomSpecialtyKeywords)) {
    const hasSymptomKeyword = keywords.some((keyword) => normalizedSymptoms.includes(keyword));
    const hasDoctorSpecialty = doctorText.includes(specialty);

    if (hasSymptomKeyword && hasDoctorSpecialty) {
      score += 25;
    }
  }

  return score;
};

const getFallbackDoctorSuggestion = (doctors: DoctorForSuggestion[], symptoms: string) => {
  const recommendedDoctors = [...doctors]
    .sort((first, second) => {
      const scoreDifference =
        scoreDoctorForSymptoms(second, symptoms) - scoreDoctorForSymptoms(first, symptoms);

      if (scoreDifference !== 0) {
        return scoreDifference;
      }

      return second.averageRating - first.averageRating || second.experience - first.experience;
    })
    .slice(0, 3);

  const specialtyNames = Array.from(
    new Set(
      recommendedDoctors.flatMap((doctor) =>
        doctor.doctorSpecialties.map((item) => item.specialties.title)
      )
    )
  ).slice(0, 4);

  return {
    recommendedDoctors,
    reasoning:
      specialtyNames.length > 0
        ? `Matched your symptoms with available doctors in ${specialtyNames.join(', ')}.`
        : 'Matched your symptoms with the highest rated available doctors.',
  };
};

const normalizeRecommendedDoctors = (
  aiRecommendedDoctors: unknown,
  doctors: DoctorForSuggestion[],
  symptoms: string
) => {
  if (!Array.isArray(aiRecommendedDoctors)) {
    return getFallbackDoctorSuggestion(doctors, symptoms).recommendedDoctors;
  }

  const matchedDoctors = aiRecommendedDoctors
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const doctor = item as { id?: unknown; email?: unknown; name?: unknown };

      return doctors.find((availableDoctor) => {
        return (
          (typeof doctor.id === 'string' && availableDoctor.id === doctor.id) ||
          (typeof doctor.name === 'string' &&
            availableDoctor.name.toLowerCase() === doctor.name.toLowerCase())
        );
      });
    })
    .filter((doctor): doctor is DoctorForSuggestion => Boolean(doctor));

  if (matchedDoctors.length === 0) {
    return getFallbackDoctorSuggestion(doctors, symptoms).recommendedDoctors;
  }

  return Array.from(new Map(matchedDoctors.map((doctor) => [doctor.id, doctor])).values()).slice(
    0,
    3
  );
};

/*
 * Get all doctors (paginated & filterable)
 */
const getAllDoctorFromDB = async (
  filters: any,
  options: IOptions,
  includePrivate: boolean = false
) => {
  const { page, limit, skip } = paginationHelper.calcPagination(options);

  const {
    searchTerm,
    specialties,
    minFee,
    maxFee,
    minRating,
    minExperience,
    availableDate,
    ...filterData
  } = filters;

  const andConditions: Prisma.DoctorWhereInput[] = [];

  if (searchTerm) {
    const searchableFields = includePrivate
      ? doctorSearchableFields
      : PUBLIC_DOCTOR_SEARCHABLE_FIELDS;
    andConditions.push({
      OR: searchableFields.map((field) => ({
        [field]: {
          contains: searchTerm,
          mode: 'insensitive',
        },
      })),
    });
  }

  // doctor -> doctor specialties -> specialties -> title
  // handle multiple specialties: ?specialties=spec1&specialties=spec2
  if (specialties && specialties.length > 0) {
    // Convert to array if single string
    const specialtiesArray = Array.isArray(specialties) ? specialties : [specialties];

    andConditions.push({
      doctorSpecialties: {
        some: {
          specialties: {
            title: {
              in: specialtiesArray,
              mode: 'insensitive',
            },
          },
        },
      },
    });
  }

  // Fee range filter
  if (minFee !== undefined || maxFee !== undefined) {
    const feeFilter: Prisma.IntFilter = {};
    if (minFee !== undefined && !isNaN(Number(minFee))) {
      feeFilter.gte = Number(minFee);
    }
    if (maxFee !== undefined && !isNaN(Number(maxFee))) {
      feeFilter.lte = Number(maxFee);
    }
    if (Object.keys(feeFilter).length > 0) {
      andConditions.push({
        appointmentFee: feeFilter,
      });
    }
  }

  // Minimum rating filter
  if (minRating !== undefined && !isNaN(Number(minRating))) {
    andConditions.push({
      averageRating: {
        gte: Number(minRating),
      },
    });
  }

  // Minimum experience filter
  if (minExperience !== undefined && !isNaN(Number(minExperience))) {
    andConditions.push({
      experience: {
        gte: Number(minExperience),
      },
    });
  }

  // Available date filter
  if (availableDate) {
    const targetDate = new Date(availableDate);
    if (!isNaN(targetDate.getTime())) {
      const startOfDay = new Date(targetDate);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(targetDate);
      endOfDay.setUTCHours(23, 59, 59, 999);

      andConditions.push({
        doctorSchedules: {
          some: {
            isBooked: false,
            schedule: {
              startDateTime: {
                gte: startOfDay,
                lte: endOfDay,
              },
            },
          },
        },
      });
    }
  }

  if (Object.keys(filterData).length > 0) {
    const allowedFilterKeys = includePrivate
      ? Object.keys(filterData)
      : Object.keys(filterData).filter((key) =>
          (PUBLIC_DOCTOR_FILTER_FIELDS as readonly string[]).includes(key)
        );
    const filterConditions = allowedFilterKeys.map((key) => ({
      [key]: {
        equals: (filterData as any)[key],
      },
    }));
    andConditions.push(...filterConditions);
  }

  andConditions.push({
    isDeleted: false,
    ...(includePrivate ? {} : { verificationStatus: VerificationStatus.VERIFIED }),
  });

  const whereConditions: Prisma.DoctorWhereInput =
    andConditions.length > 0 ? { AND: andConditions } : {};

  const result = await prisma.doctor.findMany({
    where: whereConditions,
    skip,
    take: limit,
    orderBy:
      options.sortBy && options.sortBy
        ? { [options.sortBy]: options.orderBy }
        : { averageRating: 'desc' },
    include: {
      doctorSpecialties: {
        include: {
          specialties: {
            select: {
              title: true,
            },
          },
        },
      },
      doctorSchedules: {
        where: {
          isBooked: false,
          schedule: { startDateTime: { gt: new Date() } },
        },
        include: {
          schedule: true,
        },
      },
      reviews: {
        select: {
          rating: true,
        },
      },
    },
  });
  const total = await prisma.doctor.count({
    where: whereConditions,
  });
  return {
    meta: {
      total,
      page,
      limit,
    },
    data: includePrivate ? result : result.map((doc) => sanitizePublicDoctor(doc)),
  };
};

/*
 * Update doctor profile info (atomic with transaction)
 */
const updateProfileInfoIntoDB = async (id: string, payload: IDoctorUpdateInput) => {
  const { specialties, removeSpecialties, ...doctorData } = payload;

  const doctorInfo = await prisma.doctor.findUniqueOrThrow({
    where: {
      id,
      isDeleted: false,
    },
  });

  await prisma.$transaction(async (transactionClient) => {
    // Step 1: Update doctor basic data
    if (Object.keys(doctorData).length > 0) {
      await transactionClient.doctor.update({
        where: {
          id,
        },
        data: doctorData,
      });
    }

    // Step 2: Remove specialties if provided
    if (removeSpecialties && Array.isArray(removeSpecialties) && removeSpecialties.length > 0) {
      // Validate that specialties to remove exist for this doctor
      const existingDoctorSpecialties = await transactionClient.doctorSpecialties.findMany({
        where: {
          doctorId: doctorInfo.id,
          specialtiesId: {
            in: removeSpecialties,
          },
        },
      });

      if (existingDoctorSpecialties.length !== removeSpecialties.length) {
        const foundIds = existingDoctorSpecialties.map((ds) => ds.specialtiesId);
        const notFound = removeSpecialties.filter((id) => !foundIds.includes(id));
        throw new Error(`Cannot remove non-existent specialties: ${notFound.join(', ')}`);
      }

      // Delete the specialties
      await transactionClient.doctorSpecialties.deleteMany({
        where: {
          doctorId: doctorInfo.id,
          specialtiesId: {
            in: removeSpecialties,
          },
        },
      });
    }

    // Step 3: Add new specialties if provided
    if (specialties && Array.isArray(specialties) && specialties.length > 0) {
      // Verify all specialties exist in Specialties table
      const existingSpecialties = await transactionClient.specialties.findMany({
        where: {
          id: {
            in: specialties,
          },
        },
        select: {
          id: true,
        },
      });

      const existingSpecialtyIds = existingSpecialties.map((s) => s.id);
      const invalidSpecialties = specialties.filter((id) => !existingSpecialtyIds.includes(id));

      if (invalidSpecialties.length > 0) {
        throw new Error(`Invalid specialty IDs: ${invalidSpecialties.join(', ')}`);
      }

      // Check for duplicates - don't add specialties that already exist
      const currentDoctorSpecialties = await transactionClient.doctorSpecialties.findMany({
        where: {
          doctorId: doctorInfo.id,
          specialtiesId: {
            in: specialties,
          },
        },
        select: {
          specialtiesId: true,
        },
      });

      const currentSpecialtyIds = currentDoctorSpecialties.map((ds) => ds.specialtiesId);
      const newSpecialties = specialties.filter((id) => !currentSpecialtyIds.includes(id));

      // Only create new specialties that don't already exist
      if (newSpecialties.length > 0) {
        const doctorSpecialtiesData = newSpecialties.map((specialtyId) => ({
          doctorId: doctorInfo.id,
          specialtiesId: specialtyId,
        }));

        await transactionClient.doctorSpecialties.createMany({
          data: doctorSpecialtiesData,
        });
      }
    }
  });

  // Step 4: Return updated doctor with specialties
  const result = await prisma.doctor.findUnique({
    where: {
      id: doctorInfo.id,
    },
    include: {
      doctorSpecialties: {
        include: {
          specialties: true,
        },
      },
    },
  });

  return result;
};

/*
 * Get single doctor by ID
 */
const getSingleDoctorByIDFromDB = async (id: string, includePrivate: boolean = false) => {
  const doctor = await prisma.doctor.findUnique({
    where: { id, isDeleted: false },
    include: {
      doctorSpecialties: {
        include: {
          specialties: true,
        },
      },
      doctorSchedules: {
        where: {
          isBooked: false,
          schedule: { startDateTime: { gt: new Date() } },
        },
        include: {
          schedule: true,
        },
      },
      reviews: true,
    },
  });

  if (
    !doctor ||
    doctor.isDeleted ||
    (!includePrivate && doctor.verificationStatus !== VerificationStatus.VERIFIED)
  ) {
    throw new AppError(StatusCode.NOT_FOUND, 'Doctor not found');
  }

  const mappedDoctor = {
    ...doctor,
    doctorSpecialties: doctor.doctorSpecialties.map((ds) => ({
      id: ds.specialties.id,
      title: ds.specialties.title,
      icon: ds.specialties.icon,
    })),
  };

  return includePrivate ? mappedDoctor : sanitizePublicDoctor(mappedDoctor);
};

/*
 * Soft delete doctor by ID
 */
const deleteDoctorByIDFromDB = async (id: string) => {
  const existingDoctor = await prisma.doctor.findUnique({
    where: { id },
  });

  if (!existingDoctor || existingDoctor.isDeleted) {
    throw new AppError(StatusCode.NOT_FOUND, 'Doctor not found');
  }

  // Soft delete
  const updatedDoctor = await prisma.doctor.update({
    where: { id },
    data: { isDeleted: true },
  });

  await logAuditEvent({
    action: 'DOCTOR_DELETED',
    resourceType: 'Doctor',
    resourceId: id,
    oldData: { isDeleted: false, name: existingDoctor.name, email: existingDoctor.email },
    newData: { isDeleted: true },
  });

  return updatedDoctor;
};

/*
 * Get AI suggested Doctors
 */
const getAISuggestionFromDB = async (payload: { symptoms: string }) => {
  const symptoms = payload?.symptoms?.trim();

  if (!symptoms || symptoms.length < 5) {
    throw new AppError(StatusCode.BAD_REQUEST, 'Symptoms are required!');
  }

  // 🩺 1. Fetch verified doctors from DB (sanitized to public clinical fields only)
  const rawDoctors = await prisma.doctor.findMany({
    where: {
      isDeleted: false,
      verificationStatus: 'VERIFIED',
    },
    select: {
      id: true,
      name: true,
      profilePhoto: true,
      experience: true,
      gender: true,
      appointmentFee: true,
      qualification: true,
      currentWorkingPlace: true,
      averageRating: true,
      designation: true,
      verificationStatus: true,
      doctorSpecialties: {
        include: { specialties: true },
      },
    },
  });

  const doctors = rawDoctors.map((doc) => sanitizePublicDoctor(doc)) as DoctorForSuggestion[];

  if (doctors.length === 0) {
    return {
      totalDoctors: 0,
      recommendedDoctors: [],
      reasoning: 'No available doctors found at this moment.',
    };
  }

  const fallbackSuggestion = getFallbackDoctorSuggestion(doctors, symptoms);

  if (!envVars.OPEN_ROUTER_API_KEY) {
    return {
      totalDoctors: doctors.length,
      ...fallbackSuggestion,
      reasoning: `${fallbackSuggestion.reasoning} AI provider is not configured, so this recommendation used local matching.`,
    };
  }

  // 🧠 2. Prepare the AI prompt
  const prompt = `
You are an AI medical assistant. Based on the given symptoms, suggest the top 3 most suitable doctors from the provided list.

Each doctor includes specialties and experience. Choose only those that are relevant to the symptoms.

### Symptoms:
${symptoms}

### Doctor list (JSON):
${JSON.stringify(doctors, null, 2)}

Return your answer **strictly in JSON format**:
{
  "recommendedDoctors": [/* array of top 3 doctor objects from the list */],
  "reasoning": "short explanation of why these doctors were selected"
}
`;

  // 🤖 3. Call OpenRouter Free Model
  let aiSuggestionText = '';
  try {
    const completion = await openAIConfig.chat.completions.create({
      model: 'tngtech/deepseek-r1t2-chimera:free',
      messages: [
        {
          role: 'system',
          content:
            'You are a helpful AI medical assistant that returns structured JSON responses only.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    aiSuggestionText = completion?.choices?.[0]?.message?.content?.trim() || '';
  } catch (error: any) {
    console.error('AI Suggestion Error:', error);
    return {
      totalDoctors: doctors.length,
      ...fallbackSuggestion,
      reasoning: `${fallbackSuggestion.reasoning} AI provider was unavailable, so this recommendation used local matching.`,
    };
  }

  // 🧩 4. Safely parse AI JSON output
  let aiSuggestion;
  try {
    const jsonMatch = aiSuggestionText.match(/\{[\s\S]*\}/);
    aiSuggestion = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
  } catch {
    console.warn('Invalid JSON from AI, returning raw text.');
    aiSuggestion = { recommendedDoctors: [], reasoning: aiSuggestionText };
  }

  // 🏁 5. Return final response
  return {
    totalDoctors: doctors.length,
    recommendedDoctors: normalizeRecommendedDoctors(
      aiSuggestion?.recommendedDoctors,
      doctors,
      symptoms
    ),
    reasoning: aiSuggestion?.reasoning || fallbackSuggestion.reasoning,
  };
};

const updateDoctorVerificationDocumentsIntoDB = async (
  user: JwtPayload,
  files: { licenseDocument?: string; degreeDocument?: string }
) => {
  const doctor = await prisma.doctor.findFirstOrThrow({
    where: { email: user.email, isDeleted: false },
  });

  if (doctor.verificationStatus === 'VERIFIED') {
    throw new AppError(
      StatusCode.FORBIDDEN,
      'Verified credentials cannot be replaced. Contact an administrator to request an update.'
    );
  }

  if (
    !(files.licenseDocument || doctor.licenseDocumentUrl) ||
    !(files.degreeDocument || doctor.degreeDocumentUrl)
  ) {
    throw new AppError(
      StatusCode.BAD_REQUEST,
      'A license certificate and a degree certificate are required before submitting verification.'
    );
  }

  const updateData: Prisma.DoctorUpdateInput = {
    verificationStatus: 'UNDER_REVIEW',
  };

  if (files.licenseDocument) {
    updateData.licenseDocumentUrl = files.licenseDocument;
  }
  if (files.degreeDocument) {
    updateData.degreeDocumentUrl = files.degreeDocument;
  }

  const updatedDoctor = await prisma.doctor.update({
    where: { id: doctor.id },
    data: updateData,
  });

  await logAuditEvent({
    userId: user.userId,
    userEmail: user.email,
    userRole: user.role,
    action: 'DOCTOR_VERIFICATION_DOCS_SUBMITTED',
    resourceType: 'Doctor',
    resourceId: doctor.id,
    newData: updateData,
  });

  return updatedDoctor;
};

const updateDoctorVerificationStatusIntoDB = async (
  adminUser: JwtPayload,
  doctorId: string,
  payload: { status: 'VERIFIED' | 'REJECTED'; rejectionReason?: string }
) => {
  const doctor = await prisma.doctor.findUniqueOrThrow({
    where: { id: doctorId, isDeleted: false },
  });

  const isVerified = payload.status === 'VERIFIED';
  if (isVerified && (!doctor.licenseDocumentUrl || !doctor.degreeDocumentUrl)) {
    throw new AppError(
      StatusCode.BAD_REQUEST,
      'A license certificate and a degree certificate are required before verification.'
    );
  }

  if (doctor.verificationStatus === 'VERIFIED' && payload.status === 'REJECTED') {
    throw new AppError(StatusCode.BAD_REQUEST, 'A verified doctor cannot be rejected.');
  }

  const updatedDoctor = await prisma.doctor.update({
    where: { id: doctorId },
    data: {
      verificationStatus: payload.status,
      verifiedAt: isVerified ? new Date() : null,
      verifiedBy: isVerified ? adminUser.userId : null,
      rejectionReason: isVerified
        ? null
        : payload.rejectionReason || 'Credentials could not be verified',
    },
  });

  await logAuditEvent({
    userId: adminUser.userId,
    userEmail: adminUser.email,
    userRole: adminUser.role,
    action: `DOCTOR_VERIFICATION_${payload.status}`,
    resourceType: 'Doctor',
    resourceId: doctorId,
    oldData: { verificationStatus: doctor.verificationStatus },
    newData: {
      verificationStatus: payload.status,
      rejectionReason: payload.rejectionReason,
    },
  });

  return updatedDoctor;
};

export const DoctorService = {
  getAllDoctorFromDB,
  updateProfileInfoIntoDB,
  getSingleDoctorByIDFromDB,
  deleteDoctorByIDFromDB,
  getAISuggestionFromDB,
  updateDoctorVerificationDocumentsIntoDB,
  updateDoctorVerificationStatusIntoDB,
};
