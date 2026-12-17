import type {
  LensCustomizationSummary,
  PrescriptionData,
} from '@/types/eyewear';
import type {
  StoredCustomizationData,
  StoredPrescriptionData,
} from '@/models/subschemas';

/** Drops internal storage fields (`storageKey`, `fileUrl`) before they leave. */
export function toPrescriptionDto(stored: StoredPrescriptionData): PrescriptionData {
  return {
    method: stored.method,
    od: { ...stored.od },
    os: { ...stored.os },
    pdMode: stored.pdMode,
    pdSingle: stored.pdSingle,
    pdRight: stored.pdRight,
    pdLeft: stored.pdLeft,
    ...(stored.uploadedFileName ? { uploadedFileName: stored.uploadedFileName } : {}),
    ...(stored.uploadedFileSize ? { uploadedFileSize: stored.uploadedFileSize } : {}),
    ...(stored.uploadedFileBytes !== undefined
      ? { uploadedFileBytes: stored.uploadedFileBytes }
      : {}),
    ...(stored.uploadedFileType ? { uploadedFileType: stored.uploadedFileType } : {}),
    ...(stored.uploadedFileStored !== undefined
      ? { uploadedFileStored: stored.uploadedFileStored }
      : {}),
    ...(stored.clinicName ? { clinicName: stored.clinicName } : {}),
  };
}

/** `StoredCustomizationData` -> the frontend `LensCustomizationSummary` shape. */
export function toCustomizationDto(
  stored: StoredCustomizationData
): LensCustomizationSummary {
  return {
    configKey: stored.configKey,
    usageId: stored.usageId,
    usageLabel: stored.usageLabel,
    prescriptionSummary: stored.prescriptionSummary,
    ...(stored.prescriptionData
      ? { prescriptionData: toPrescriptionDto(stored.prescriptionData) }
      : {}),
    lensTypeLabel: stored.lensTypeLabel,
    lensIndexLabel: stored.lensIndexLabel,
    coatingLabel: stored.coatingLabel,
    enhancementsSummary: [...stored.enhancementsSummary],
    breakdown: stored.breakdown.map((line) => ({ ...line })),
  };
}
