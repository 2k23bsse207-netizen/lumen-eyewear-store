import type {
  CoatingId,
  LensCustomizationSummary,
  LensIndexId,
  LensTypeId,
  LensUsageId,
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
    usageId: stored.usageId as LensUsageId,
    usageLabel: stored.usageLabel,
    prescriptionSummary: stored.prescriptionSummary,
    ...(stored.prescriptionData
      ? { prescriptionData: toPrescriptionDto(stored.prescriptionData) }
      : {}),
    ...(stored.lensTypeId ? { lensTypeId: stored.lensTypeId as LensTypeId } : {}),
    lensTypeLabel: stored.lensTypeLabel,
    ...(stored.tintColor ? { tintColor: stored.tintColor } : {}),
    ...(stored.lensIndexId ? { lensIndexId: stored.lensIndexId as LensIndexId } : {}),
    lensIndexLabel: stored.lensIndexLabel,
    ...(stored.coatingId ? { coatingId: stored.coatingId as CoatingId } : {}),
    coatingLabel: stored.coatingLabel,
    ...(stored.isPolarized !== undefined ? { isPolarized: stored.isPolarized } : {}),
    ...(stored.engraving
      ? {
          engraving: { ...stored.engraving },
          insideEngraving: stored.engraving.insideEnabled,
          outsideEngraving: stored.engraving.outsideEnabled,
        }
      : {}),
    ...(stored.extraAddOns && stored.extraAddOns.length > 0
      ? { extraAddOnIds: [...stored.extraAddOns] }
      : {}),
    enhancementsSummary: [...stored.enhancementsSummary],
    breakdown: stored.breakdown.map((line) => ({ ...line })),
  };
}
