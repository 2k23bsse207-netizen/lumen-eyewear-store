'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Edit3,
  FileCheck2,
  HelpCircle,
  Upload,
} from 'lucide-react';
import {
  ADD_VALUES,
  CYL_VALUES,
  PD_DUAL_VALUES,
  PD_SINGLE_VALUES,
  SPH_VALUES,
  validatePrescription,
  validatePrescriptionFile,
} from '@/lib/lensConfig';
import {
  getUsageConfig,
  type ProductCustomizationOption,
} from '@/lib/productCustomizationShared';
import { PrescriptionData } from '@/types/eyewear';

interface StepPrescriptionFormProps {
  selectedUsage: ProductCustomizationOption;
  prescription: PrescriptionData;
  onChangePrescription: (next: PrescriptionData) => void;
  onSwitchToSingleVision: () => void;
  canSwitchToSingleVision?: boolean;
  onContinue: () => void;
}

export function StepPrescriptionForm({
  selectedUsage,
  prescription,
  onChangePrescription,
  onSwitchToSingleVision,
  canSwitchToSingleVision = true,
  onContinue,
}: StepPrescriptionFormProps) {
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showPdGuide, setShowPdGuide] = useState(false);

  const usageCfg = getUsageConfig(selectedUsage);
  const usage = {
    requiresRx: usageCfg.requiresRx,
    requiresAdd: usageCfg.requiresAdd,
    title: selectedUsage.name,
  };

  const handleContinueClick = () => {
    const result = validatePrescription(prescription, selectedUsage.code, {
      requiresRx: usage.requiresRx,
      requiresAdd: usage.requiresAdd,
    });
    if (!result.valid) {
      setValidationErrors(result.errors);
      return;
    }
    setValidationErrors([]);
    onContinue();
  };

  if (!usage.requiresRx) {
    return (
      <div className="space-y-5">
        <div className="text-center">
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
            Prescription Details
          </h2>
          <p className="text-xs text-gray-600 mt-1">
            You selected <strong className="text-gray-900">Non-prescription</strong> frames.
          </p>
        </div>

        <div className="rounded-2xl border border-[#CBE6EE] bg-[#E3F2F6]/50 p-6 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-[#054A50] mx-auto" />
          <h3 className="font-bold text-base text-gray-950">
            No Doctor Prescription Required
          </h3>
          <p className="text-xs sm:text-sm text-gray-700 max-w-md mx-auto leading-relaxed">
            Your lenses will be crafted with zero-power optical clarity—ready for Lumen blue-light filtering, Transitions®, or polarized sun tints on the next step.
          </p>
          {canSwitchToSingleVision && (
            <button
              type="button"
              onClick={onSwitchToSingleVision}
              className="text-xs font-bold text-[#054A50] underline cursor-pointer"
            >
              Need prescription lenses instead? Switch to Single Vision
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
        >
          <span>Continue to Lens Options</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const updateEye = (
    eye: 'od' | 'os',
    field: 'sph' | 'cyl' | 'axis' | 'add',
    value: string
  ) => {
    setValidationErrors([]);
    onChangePrescription({
      ...prescription,
      [eye]: {
        ...prescription[eye],
        [field]: value,
        ...(field === 'cyl' && parseFloat(value) === 0 ? { axis: '' } : {}),
      },
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const fileCheck = validatePrescriptionFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!fileCheck.valid) {
      setValidationErrors([fileCheck.error || 'Invalid prescription file.']);
      onChangePrescription({
        ...prescription,
        method: 'upload',
        uploadedFileName: undefined,
        uploadedFileSize: undefined,
        uploadedFileBytes: undefined,
        uploadedFileType: undefined,
        uploadedFileStored: undefined,
      });
      return;
    }

    setValidationErrors([]);
    onChangePrescription({
      ...prescription,
      method: 'upload',
      uploadedFileName: file.name,
      uploadedFileSize: fileCheck.formattedSize,
      uploadedFileBytes: file.size,
      uploadedFileType: file.type || undefined,
      uploadedFileStored: false,
    });
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
          How would you like to provide your prescription?
        </h2>
        <p className="text-xs text-gray-600 mt-1">
          Selected usage: <strong className="text-[#054A50]">{usage.title}</strong>
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[
          {
            id: 'manual' as const,
            label: 'Enter Manually',
            sub: 'Fill in SPH, CYL, AXIS & PD',
            icon: Edit3,
          },
          {
            id: 'upload' as const,
            label: 'Upload RX',
            sub: 'Photo or PDF from your doctor',
            icon: Upload,
          },
          {
            id: 'later' as const,
            label: 'Provide Later',
            sub: 'Send after checkout',
            icon: Clock,
          },
        ].map((mode) => {
          const Icon = mode.icon;
          const active = prescription.method === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                setValidationErrors([]);
                onChangePrescription({ ...prescription, method: mode.id });
              }}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                active
                  ? 'border-[#054A50] bg-[#E3F2F6]/45 ring-1 ring-[#054A50]'
                  : 'border-gray-200 bg-white hover:border-gray-400'
              }`}
            >
              <Icon
                className={`w-4 h-4 mb-1.5 ${
                  active ? 'text-[#054A50]' : 'text-gray-500'
                }`}
              />
              <p className="font-bold text-xs text-gray-950">{mode.label}</p>
              <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">{mode.sub}</p>
            </button>
          );
        })}
      </div>

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 space-y-1 text-xs text-rose-800"
        >
          {validationErrors.map((err) => (
            <div key={err} className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {prescription.method === 'manual' && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 space-y-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[460px]">
              <thead>
                <tr className="border-b border-gray-200 text-gray-600">
                  <th className="py-2 pr-3 font-bold uppercase tracking-wider">Eye</th>
                  <th className="py-2 px-2 font-bold uppercase tracking-wider">
                    SPH (Sphere)
                  </th>
                  <th className="py-2 px-2 font-bold uppercase tracking-wider">
                    CYL (Cylinder)
                  </th>
                  <th className="py-2 px-2 font-bold uppercase tracking-wider">
                    AXIS (1–180)
                  </th>
                  {usage.requiresAdd && (
                    <th className="py-2 pl-2 font-bold uppercase tracking-wider">ADD</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(
                  [
                    { key: 'od', label: 'Right (OD)' },
                    { key: 'os', label: 'Left (OS)' },
                  ] as const
                ).map((eyeRow) => {
                  const eyeData = prescription[eyeRow.key];
                  const cylActive = parseFloat(eyeData.cyl) !== 0;

                  return (
                    <tr key={eyeRow.key}>
                      <td className="py-3 pr-3 font-bold text-gray-900 whitespace-nowrap">
                        {eyeRow.label}
                      </td>
                      <td className="py-3 px-2">
                        <select
                          aria-label={`${eyeRow.label} Sphere`}
                          value={eyeData.sph}
                          onChange={(e) => updateEye(eyeRow.key, 'sph', e.target.value)}
                          className="w-full h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums focus:outline-none focus:border-[#054A50]"
                        >
                          {SPH_VALUES.map((val) => (
                            <option key={val} value={val}>
                              {val}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-2">
                        <select
                          aria-label={`${eyeRow.label} Cylinder`}
                          value={eyeData.cyl}
                          onChange={(e) => updateEye(eyeRow.key, 'cyl', e.target.value)}
                          className="w-full h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums focus:outline-none focus:border-[#054A50]"
                        >
                          {CYL_VALUES.map((val) => (
                            <option key={val} value={val}>
                              {val}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-2">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          disabled={!cylActive}
                          placeholder={cylActive ? '1-180' : 'N/A'}
                          aria-label={`${eyeRow.label} Axis`}
                          value={cylActive ? eyeData.axis : ''}
                          onChange={(e) => updateEye(eyeRow.key, 'axis', e.target.value)}
                          className={`w-full h-9 px-2.5 rounded-lg border text-xs font-semibold tabular-nums focus:outline-none ${
                            cylActive
                              ? 'border-gray-300 bg-white focus:border-[#054A50]'
                              : 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                          }`}
                        />
                      </td>
                      {usage.requiresAdd && (
                        <td className="py-3 pl-2">
                          <select
                            aria-label={`${eyeRow.label} Add power`}
                            value={eyeData.add}
                            onChange={(e) => updateEye(eyeRow.key, 'add', e.target.value)}
                            className="w-full h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums focus:outline-none focus:border-[#054A50]"
                          >
                            {ADD_VALUES.map((val) => (
                              <option key={val} value={val}>
                                {val}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-gray-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-900">
                  Pupillary Distance (PD)
                </span>
                <button
                  type="button"
                  onClick={() => setShowPdGuide((g) => !g)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50] hover:underline cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>What&apos;s PD?</span>
                </button>
              </div>

              <div className="inline-flex rounded-full bg-gray-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setValidationErrors([]);
                    onChangePrescription({ ...prescription, pdMode: 'single' });
                  }}
                  className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                    prescription.pdMode === 'single'
                      ? 'bg-white text-[#054A50] shadow-xs'
                      : 'text-gray-600'
                  }`}
                >
                  Single PD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setValidationErrors([]);
                    onChangePrescription({ ...prescription, pdMode: 'dual' });
                  }}
                  className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                    prescription.pdMode === 'dual'
                      ? 'bg-white text-[#054A50] shadow-xs'
                      : 'text-gray-600'
                  }`}
                >
                  Dual PD (R/L)
                </button>
              </div>
            </div>

            {showPdGuide && (
              <p className="text-xs text-gray-600 bg-[#F6F9FA] border border-gray-200 rounded-lg p-3 leading-relaxed">
                Pupillary Distance (PD) measures the distance in millimeters between the centers of your pupils so your optical centers align accurately. Most adults fall between 58 mm and 68 mm (average 63 mm).
              </p>
            )}

            {prescription.pdMode === 'single' ? (
              <div className="max-w-[220px]">
                <select
                  aria-label="Single Pupillary Distance in millimeters"
                  value={prescription.pdSingle}
                  onChange={(e) => {
                    setValidationErrors([]);
                    onChangePrescription({ ...prescription, pdSingle: e.target.value });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums focus:outline-none focus:border-[#054A50]"
                >
                  {PD_SINGLE_VALUES.map((pd) => (
                    <option key={pd} value={pd}>
                      {pd} mm {pd === '63' ? '(Adult Average)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 max-w-xs">
                <div>
                  <label
                    htmlFor="pd-right-select"
                    className="block text-[11px] font-semibold text-gray-600 mb-1"
                  >
                    Right PD (OD)
                  </label>
                  <select
                    id="pd-right-select"
                    aria-label="Right Eye (OD) Pupillary Distance in millimeters"
                    value={prescription.pdRight}
                    onChange={(e) => {
                      setValidationErrors([]);
                      onChangePrescription({ ...prescription, pdRight: e.target.value });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums"
                  >
                    {PD_DUAL_VALUES.map((pd) => (
                      <option key={pd} value={pd}>
                        {pd} mm
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="pd-left-select"
                    className="block text-[11px] font-semibold text-gray-600 mb-1"
                  >
                    Left PD (OS)
                  </label>
                  <select
                    id="pd-left-select"
                    aria-label="Left Eye (OS) Pupillary Distance in millimeters"
                    value={prescription.pdLeft}
                    onChange={(e) => {
                      setValidationErrors([]);
                      onChangePrescription({ ...prescription, pdLeft: e.target.value });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold tabular-nums"
                  >
                    {PD_DUAL_VALUES.map((pd) => (
                      <option key={pd} value={pd}>
                        {pd} mm
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {prescription.method === 'upload' && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#054A50]/35 bg-[#F6F9FA] hover:bg-[#E3F2F6]/40 transition-colors p-6 text-center cursor-pointer">
            <Upload className="w-7 h-7 text-[#054A50] mb-2" />
            <span className="font-bold text-sm text-gray-950">
              {prescription.uploadedFileName
                ? 'Replace Prescription File'
                : 'Upload Photo or PDF of Your Prescription'}
            </span>
            <span className="text-xs text-gray-500 mt-1">
              Supports JPG, PNG, HEIC, or PDF up to 10 MB
            </span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.heic,.heif,.pdf,image/jpeg,image/png,image/heic,image/heif,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {prescription.uploadedFileName ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck2 className="w-4 h-4 text-[#054A50] shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-gray-950 truncate">
                    {prescription.uploadedFileName}
                  </p>
                  <p className="text-gray-700">
                    {prescription.uploadedFileSize} · Validated locally (file metadata only — not uploaded or stored)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setValidationErrors([]);
                  onChangePrescription({
                    ...prescription,
                    uploadedFileName: undefined,
                    uploadedFileSize: undefined,
                    uploadedFileBytes: undefined,
                    uploadedFileType: undefined,
                    uploadedFileStored: undefined,
                  });
                }}
                className="text-xs font-bold text-[#054A50] underline shrink-0 cursor-pointer"
              >
                Remove
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-gray-500 text-center leading-relaxed">
              File format and size (up to 10 MB) are checked locally in your browser. Selected files are not uploaded or stored because no cloud file storage is connected.
            </p>
          )}

          <div>
            <label
              htmlFor="clinic-name"
              className="block text-xs font-bold text-gray-800 mb-1"
            >
              Optometrist / Clinic Name (Optional)
            </label>
            <input
              id="clinic-name"
              type="text"
              value={prescription.clinicName || ''}
              onChange={(e) =>
                onChangePrescription({ ...prescription, clinicName: e.target.value })
              }
              placeholder="e.g. Pacific Vision Care"
              className="w-full h-9 px-3 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#054A50]"
            />
          </div>
        </div>
      )}

      {prescription.method === 'later' && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Clock className="w-5 h-5 text-[#054A50] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-gray-950">
                Lock in your frame &amp; lens pricing today
              </h3>
              <p className="text-xs text-gray-700 mt-1 leading-relaxed">
                You can complete your bag customization now and send or upload your prescription within 14 days via your confirmation email. Our opticians will verify your PD and lens index before crafting.
              </p>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleContinueClick}
        className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
      >
        <span>Continue to Lens &amp; Coatings</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
