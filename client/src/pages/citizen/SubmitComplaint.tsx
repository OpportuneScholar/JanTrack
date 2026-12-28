import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  Crosshair,
  ImagePlus,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ApiError, api, get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import type { AiAnalysis, Category, Complaint, Place } from '../../lib/types';
import { STATUS_LABELS } from '../../lib/format';
import MapView, { DEFAULT_CENTER } from '../../components/MapView';
import { AiSourceBadge } from '../../components/ComplaintBits';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
} from '../../components/ui';

const MAX_IMAGES = 4;
const MAX_MB = 5;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const ACTIVE_STATUSES = ['submitted', 'under_review', 'assigned', 'in_progress', 'marked_resolved', 'awaiting_verification', 'reopened', 'escalated'];

interface Photo {
  file: File;
  url: string;
}

interface AreaComplaintSummary {
  id: string;
  complaintId: string;
  title: string;
  status: string;
}

export default function SubmitComplaint() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [severity, setSeverity] = useState<'minor' | 'moderate' | 'major' | 'critical'>('moderate');
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [aiEdited, setAiEdited] = useState(false);

  // Location state
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | undefined>(undefined);
  const [locSource, setLocSource] = useState<'gps' | 'map' | 'search' | 'manual'>('map');
  const [locFields, setLocFields] = useState({ address: '', area: '', district: '', state: '', pincode: '' });
  const [locating, setLocating] = useState(false);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Place[]>([]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Area duplicate check: if the registered area already has active complaints, ask first.
  const [areaCheck, setAreaCheck] = useState<{ area: string; items: AreaComplaintSummary[] } | null>(null);
  const [areaPopupOpen, setAreaPopupOpen] = useState(false);
  const [sameIssueBlocked, setSameIssueBlocked] = useState(false);
  const [areaAcknowledged, setAreaAcknowledged] = useState(false);

  const checkArea = async (rawArea: string) => {
    const area = rawArea.trim();
    if (!area) return;
    try {
      // The server only returns complaints for the caller's own registered area.
      const data = await get<{ area: string; items: Complaint[] }>('/complaints/area');
      const norm = (value: string) => value.replace(/\(demo\)/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!data.area || norm(data.area) !== norm(area)) return;
      const active: AreaComplaintSummary[] = (data.items || [])
        .filter((c) => ACTIVE_STATUSES.includes(c.status))
        .map((c) => ({ id: c.id, complaintId: c.complaintId, title: c.title, status: c.status }));
      if (active.length > 0) {
        setAreaCheck({ area: data.area, items: active });
        setAreaPopupOpen(true);
      }
    } catch {
      // If the area lookup fails, the server still checks on submit.
    }
  };

  useEffect(() => {
    get('/meta/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => toast.error('Could not load complaint categories. Please reload the page.'));
    // Pre-fill location text fields from the saved profile address (never coordinates).
    if (user?.address) {
      setLocFields((f) => ({
        ...f,
        address: user.address?.line || f.address,
        area: user.address?.area || f.area,
        district: user.address?.district || f.district,
        state: user.address?.state || f.state,
        pincode: user.address?.pincode || f.pincode,
      }));
      if (user.address?.area) checkArea(user.address.area);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedCategory = useMemo(() => categories.find((c) => c.id === categoryId), [categories, categoryId]);
  const hasLocation = lat !== null && lng !== null;

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    if (list.length === 0) return;
    const next: Photo[] = [];
    for (const file of list) {
      if (!ALLOWED.includes(file.type)) {
        toast.error(`${file.name} is not a JPG, PNG or WebP image.`);
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.error(`${file.name} is larger than ${MAX_MB} MB.`);
        continue;
      }
      if (photos.length + next.length >= MAX_IMAGES) {
        toast.error(`You can attach up to ${MAX_IMAGES} photos.`);
        break;
      }
      next.push({ file, url: URL.createObjectURL(file) });
    }
    if (next.length > 0) setPhotos((p) => [...p, ...next]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removePhoto = (index: number) => {
    setPhotos((list) => {
      const target = list[index];
      if (target) URL.revokeObjectURL(target.url);
      return list.filter((_, i) => i !== index);
    });
  };

  const runAnalysis = async () => {
    setAnalyzeError('');
    const errs: Record<string, string> = {};
    if (title.trim().length < 3) errs.title = 'Add a short title (at least 3 characters) before analysing.';
    if (description.trim().length < 10) errs.description = 'Add a description (at least 10 characters) before analysing.';
    setErrors((e) => ({ ...e, ...errs }));
    if (Object.keys(errs).length > 0) return;

    const fd = new FormData();
    fd.append('title', title.trim());
    fd.append('description', description.trim());
    fd.append('address', locFields.address);
    fd.append('area', locFields.area);
    fd.append('district', locFields.district);
    fd.append('state', locFields.state);
    fd.append('pincode', locFields.pincode);
    if (photos[0]) fd.append('images', photos[0].file);

    setAnalyzing(true);
    try {
      const data = await api<{ analysis: AiAnalysis }>('/ai/analyze', { method: 'POST', formData: fd });
      const a = data.analysis;
      setAnalysis(a);
      setAiEdited(false);
      if (a.categoryId) setCategoryId(a.categoryId);
      setPriority(a.suggestedPriority);
      setSeverity(a.severity);
      if (a.improvedTitle) setTitle(a.improvedTitle);
      if (a.improvedDescription) setDescription(a.improvedDescription);
      toast.success(
        a.source === 'gemini'
          ? 'Gemini analysed your complaint. Review the suggestions and edit anything you want.'
          : 'Rule-based analysis applied. Review the suggestions and edit anything you want.'
      );
    } catch (err: any) {
      setAnalyzeError(err instanceof ApiError ? err.message : 'AI analysis failed. You can still choose the category and priority yourself.');
    } finally {
      setAnalyzing(false);
    }
  };

  const reverseGeocode = async (latitude: number, longitude: number) => {
    setReverseBusy(true);
    setLocationError('');
    try {
      const data = await get<{ place: Place }>(`/location/reverse?lat=${latitude}&lng=${longitude}`);
      const p = data.place;
      setLocFields((f) => ({
        ...f,
        address: p.address || f.address,
        area: p.area || '',
        district: p.district || '',
        state: p.state || '',
        pincode: p.pincode || '',
      }));
    } catch (err: any) {
      setLocationError(
        err instanceof ApiError
          ? `${err.message}`
          : 'Address lookup failed. The coordinates are set. Please type the area and PIN code.'
      );
    } finally {
      setReverseBusy(false);
    }
  };

  const useMyLocation = () => {
    setLocationError('');
    if (!('geolocation' in navigator)) {
      setLocationError('This browser does not support GPS. You can still set the exact point by clicking the map or searching for an address.');
      return;
    }

    const acceptPosition = async (pos: GeolocationPosition, approximate = false) => {
      const latitude = Number(pos.coords.latitude.toFixed(6));
      const longitude = Number(pos.coords.longitude.toFixed(6));
      setLat(latitude);
      setLng(longitude);
      setAccuracy(Math.round(pos.coords.accuracy));
      setLocSource('gps');
      setLocating(false);
      toast.success(approximate ? 'Approximate device location selected.' : 'Device location selected.');
      // Coordinates are saved before reverse geocoding; address lookup failure
      // must never discard a valid GPS point.
      await reverseGeocode(latitude, longitude);
    };

    const showLocationError = (err: GeolocationPositionError) => {
      setLocating(false);
      const msg =
        err.code === err.PERMISSION_DENIED
          ? 'Location permission is blocked. Allow location access for this site in your browser and make sure Windows Location Services are on. You can also click the map to set the point.'
          : err.code === err.TIMEOUT
            ? 'Device location timed out. Move near a window and try again, or click the map to set the exact point.'
            : 'The device could not provide a location. Try again with approximate location, or click the map to set the point.';
      setLocationError(msg);
    };

    setLocating(true);
    // Try precise GPS first, then ask the browser for a cached/network estimate.
    // This helps laptops where high-accuracy GPS hardware is unavailable.
    navigator.geolocation.getCurrentPosition(
      (pos) => { void acceptPosition(pos); },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          showLocationError(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => { void acceptPosition(pos, true); },
          showLocationError,
          { enableHighAccuracy: false, timeout: 18000, maximumAge: 5 * 60 * 1000 }
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30 * 1000 }
    );
  };

  const onPick = (latitude: number, longitude: number) => {
    setLat(Number(latitude.toFixed(6)));
    setLng(Number(longitude.toFixed(6)));
    setAccuracy(undefined);
    setLocSource('map');
    reverseGeocode(Number(latitude.toFixed(6)), Number(longitude.toFixed(6)));
  };

  const searchPlaces = async () => {
    if (searchQ.trim().length < 3) {
      setLocationError('Type at least 3 characters to search for a place or PIN code.');
      return;
    }
    setSearching(true);
    setLocationError('');
    try {
      const data = await get<{ results: Place[] }>(`/location/search?q=${encodeURIComponent(searchQ.trim())}`);
      setSearchResults(data.results || []);
      if ((data.results || []).length === 0) setLocationError('No place was found for this search. Try a different area name or PIN code, or click the map.');
    } catch (err: any) {
      setLocationError(err instanceof ApiError ? err.message : 'Place search failed. Please try again or click the map.');
    } finally {
      setSearching(false);
    }
  };

  const selectPlace = (p: Place) => {
    setLat(Number(p.lat.toFixed(6)));
    setLng(Number(p.lng.toFixed(6)));
    setAccuracy(undefined);
    setLocSource('search');
    setLocFields({
      address: p.displayName || p.address || '',
      area: p.area || '',
      district: p.district || '',
      state: p.state || '',
      pincode: p.pincode || '',
    });
    setSearchResults([]);
    setSearchQ(p.displayName || p.address || '');
    setLocationError('');
  };

  const validate = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (title.trim().length < 5) errs.title = 'Title must be at least 5 characters.';
    if (description.trim().length < 15) errs.description = 'Description must be at least 15 characters.';
    if (!categoryId) errs.categoryId = 'Select a category. Use "Analyse with AI" or choose one manually.';
    if (!hasLocation) errs.location = 'Set the complaint location with GPS, address search or the map.';
    return errs;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Please fix the highlighted fields before submitting.');
      return;
    }
    const fd = new FormData();
    fd.append('title', title.trim());
    fd.append('description', description.trim());
    fd.append('categoryId', categoryId);
    fd.append('priority', priority);
    fd.append('severity', severity);
    fd.append(
      'location',
      JSON.stringify({
        lat,
        lng,
        address: locFields.address.trim(),
        area: locFields.area.trim(),
        district: locFields.district.trim(),
        state: locFields.state.trim(),
        pincode: locFields.pincode.trim(),
        accuracy,
        source: locSource,
      })
    );
    if (analysis) {
      fd.append(
        'ai',
        JSON.stringify({
          source: analysis.source,
          categoryName: analysis.categoryName,
          suggestedDepartment: analysis.suggestedDepartment,
          suggestedPriority: analysis.suggestedPriority,
          severity: analysis.severity,
          summary: analysis.summary,
          improvedTitle: analysis.improvedTitle,
          improvedDescription: analysis.improvedDescription,
          confidence: analysis.confidence,
          reasoning: analysis.reasoning,
          analyzedAt: new Date().toISOString(),
        })
      );
    }
    photos.forEach((p) => fd.append('images', p.file));
    if (areaAcknowledged) fd.append('duplicateAcknowledged', 'true');

    setSubmitting(true);
    try {
      const data = await api('/complaints', { method: 'POST', formData: fd });
      toast.success(`Complaint ${data.complaint.complaintId} submitted and routed to ${data.complaint.department?.name || 'the department'}.`);
      navigate(`/app/complaints/${data.complaint.id}`);
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.fields) setErrors(err.fields);
        setSubmitError(err.message);
        // The server found active complaints in this area and the citizen has not confirmed yet.
        if (err.code === 'AREA_HAS_ACTIVE_COMPLAINTS') {
          const details = err.fields as any;
          const existing: AreaComplaintSummary[] = Array.isArray(details?.existing)
            ? details.existing.map((c: any) => ({ id: c.id, complaintId: c.complaintId, title: c.title, status: c.status }))
            : [];
          if (existing.length > 0) {
            setAreaCheck({ area: String(details.area || locFields.area.trim()), items: existing });
            setAreaPopupOpen(true);
          }
        }
      } else {
        setSubmitError('Could not submit the complaint. Please try again.');
      }
      toast.error('Complaint was not submitted. Check the form and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const center: [number, number] = hasLocation ? [lat as number, lng as number] : DEFAULT_CENTER;

  if (sameIssueBlocked && areaCheck) {
    return (
      <div>
        <PageHeader
          eyebrow="New complaint"
          title="No new complaint was created"
          description={`You said your problem is the same as an active complaint in ${areaCheck.area}. Please follow the existing complaint instead.`}
        />
        <Alert tone="info" className="mb-5" title="This problem is already reported in your area">
          Open the complaint below to see its status and progress. You do not need to file it again.
        </Alert>
        <Card>          
          <ul className="divide-y divide-slate-100">
            {areaCheck.items.map((c) => (
              <li key={c.id}>
                <Link to={`/app/complaints/${c.id}`} className="flex flex-wrap items-center gap-2 px-5 py-3.5 transition hover:bg-slate-50">
                  <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                  <span className="min-w-0 flex-1 text-sm font-semibold text-navy-900">{c.title}</span>
                  <StatusBadge status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/app/citizen/area">
            <Button variant="secondary">View all complaints in my area</Button>
          </Link>
          <Button
            onClick={() => {
              setSameIssueBlocked(false);
              setAreaAcknowledged(true);
              setAreaPopupOpen(false);
            }}
          >
            My problem is different — continue to the form
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="New complaint"
        title="Report a public problem"
        description="Describe the problem, add a photo and set the exact location. AI can suggest the category and wording, but nothing is submitted until you confirm."
      />

      {areaAcknowledged && areaCheck && (
        <Alert tone="success" className="mb-5">
          You confirmed that your problem is a different issue from the {areaCheck.items.length} active complaint
          {areaCheck.items.length === 1 ? '' : 's'} already registered in {areaCheck.area}. You can submit the form below.
        </Alert>
      )}

      <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" noValidate>
        <div className="min-w-0 space-y-6">
          {/* 1. Description + photo + AI */}
          <Card>
            <CardHeader
              title="1. Describe the problem"
              description="Say what is wrong, where it is visible and how it affects people. Only report facts you know."
              icon={Camera}
            />
            <div className="space-y-4 p-5">
              <Field label="Complaint title" htmlFor="sub-title" error={errors.title} required>
                <Input
                  id="sub-title"
                  maxLength={140}
                  placeholder="For example: Large pothole on 100 Feet Road near the school gate"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field
                label="Description"
                htmlFor="sub-desc"
                error={errors.description}
                hint="Include what you can see: size, how long it has been there, and any safety risk. Do not add guesses."
                required
              >
                <Textarea
                  id="sub-desc"
                  rows={5}
                  maxLength={3000}
                  placeholder="Describe the problem clearly…"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>

              <div>
                <p className="jt-label">
                  Photo evidence <span className="font-normal text-slate-500">(optional, up to {MAX_IMAGES} images, max {MAX_MB} MB each)</span>
                </p>
                <input
                  ref={fileInputRef}
                  id="sub-photos"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="sr-only"
                  onChange={onFiles}
                />
                <label
                  htmlFor="sub-photos"
                  className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 px-4 py-6 text-center transition hover:border-brand-400 hover:bg-brand-50/40"
                >
                  <ImagePlus className="mb-1.5 h-6 w-6 text-brand-700" />
                  <span className="text-sm font-medium text-navy-900">Add photos of the problem</span>
                  <span className="mt-0.5 text-xs text-slate-500">JPG, PNG or WebP. The first photo is used for AI analysis.</span>
                </label>
                {photos.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {photos.map((p, i) => (
                      <div key={p.url} className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <img src={p.url} alt={`Selected photo ${i + 1}`} className="h-24 w-full object-cover" />
                        <span className="absolute left-1.5 top-1.5 rounded bg-navy-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {i === 0 ? 'Main photo' : `Photo ${i + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => removePhoto(i)}
                          className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1 text-rose-700 shadow hover:bg-white"
                          aria-label={`Remove photo ${i + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                      <Sparkles className="h-4 w-4 text-brand-700" /> AI complaint analysis
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Suggests category, department, priority, severity and clearer wording from your text and main
                      photo. You can edit everything. The result shows whether AI or fallback logic was used.
                    </p>
                  </div>
                  <Button type="button" variant="secondary" onClick={runAnalysis} loading={analyzing}>
                    {analyzing ? 'Analysing…' : 'Analyse with AI'}
                  </Button>
                </div>
                {analyzeError && (
                  <Alert tone="warning" className="mt-3">
                    {analyzeError} You can still submit by choosing category and priority yourself below.
                  </Alert>
                )}
                {analysis && (
                  <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <AiSourceBadge source={analysis.source} />
                      <Badge className="bg-slate-100 text-slate-700 ring-slate-200">
                        Confidence {Math.round(analysis.confidence * 100)}%
                      </Badge>
                      {aiEdited && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Edited by you</Badge>}
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Category</dt>
                        <dd className="font-semibold text-navy-900">{analysis.categoryName}</dd>
                      </div>
                      <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Department</dt>
                        <dd className="font-semibold text-navy-900">{analysis.suggestedDepartment}</dd>
                      </div>
                      <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Priority</dt>
                        <dd className="font-semibold capitalize text-navy-900">{analysis.suggestedPriority}</dd>
                      </div>
                      <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Severity</dt>
                        <dd className="font-semibold capitalize text-navy-900">{analysis.severity}</dd>
                      </div>
                    </dl>
                    {analysis.summary && <p className="text-sm text-slate-700"><span className="font-medium text-slate-500">Summary: </span>{analysis.summary}</p>}
                    <p className="text-xs leading-relaxed text-slate-500">{analysis.reasoning}</p>
                    <p className="text-xs text-slate-500">
                      Suggestions were applied to the fields below. Edit the title, description, category or priority if
                      they are not accurate. Your edited values are what get saved.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* 2. Category + priority */}
          <Card>
            <CardHeader
              title="2. Category, priority and severity"
              description="Pre-filled from the analysis when available. You stay in control."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Category" htmlFor="sub-category" error={errors.categoryId} required>
                <Select
                  id="sub-category"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    if (analysis) setAiEdited(true);
                  }}
                >
                  <option value="">Select a category…</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.department?.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority" htmlFor="sub-priority" hint="High: danger to life or serious hazard. Medium: service problem. Low: minor issue.">
                <Select
                  id="sub-priority"
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value as typeof priority);
                    if (analysis) setAiEdited(true);
                  }}
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
              </Field>
              <Field label="Severity" htmlFor="sub-severity">
                <Select
                  id="sub-severity"
                  value={severity}
                  onChange={(e) => {
                    setSeverity(e.target.value as typeof severity);
                    if (analysis) setAiEdited(true);
                  }}
                >
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="major">Major</option>
                  <option value="critical">Critical</option>
                </Select>
              </Field>
            </div>
            {selectedCategory && (
              <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                This complaint will be routed to <span className="font-semibold text-navy-900">{selectedCategory.department?.name}</span>.
                The SLA deadline is set from the priority and department rules.
              </div>
            )}
          </Card>

          {/* 3. Location */}
          <Card>
            <CardHeader
              title="3. Complaint location"
              description="Use GPS, search an address or PIN code, or click the map. JanTrack never fills in fake coordinates."
              icon={MapPin}
            />
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={useMyLocation} loading={locating}>
                  {locating ? <Crosshair className="h-4 w-4" /> : <LocateFixed className="h-4 w-4" />}
                  {locating ? 'Detecting your location…' : 'Use my current location'}
                </Button>
                <div role="search" className="flex min-w-[240px] flex-1 gap-2">
                  <Input
                    aria-label="Search address, area or PIN code"
                    placeholder="Search area, address or PIN code…"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void searchPlaces();
                      }
                    }}
                  />
                  <Button type="button" variant="secondary" loading={searching} onClick={() => void searchPlaces()} aria-label="Search place">
                    <Search className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {searchResults.length > 0 && (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                  {searchResults.map((p, i) => (
                    <li key={`${p.lat}-${p.lng}-${i}`}>
                      <button
                        type="button"
                        onClick={() => selectPlace(p)}
                        className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm hover:bg-brand-50/60"
                      >
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                        <span>
                          <span className="block font-medium text-navy-900">{p.displayName || p.address}</span>
                          <span className="block text-xs text-slate-500">
                            {[p.area, p.district, p.state, p.pincode].filter(Boolean).join(', ')}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {locationError && <Alert tone="warning">{locationError}</Alert>}

              <MapView
                height="320px"
                center={center}
                zoom={hasLocation ? 15 : 5}
                onPick={onPick}
                picked={hasLocation ? { lat: lat as number, lng: lng as number } : null}
                pickLabel="!"
                recenter
              />
              <p className="text-xs text-slate-500">
                Click or tap on the map to place the exact spot. {reverseBusy && <span className="font-medium text-brand-700">Looking up the address…</span>}
              </p>

              {errors.location && (
                <Alert tone="error">{errors.location}</Alert>
              )}

              {hasLocation ? (
                <div className="rounded-lg border border-brand-200 bg-brand-50/60 px-4 py-3 text-sm">
                  <p className="font-semibold text-navy-900">
                    Coordinates selected: <span className="font-mono">{lat?.toFixed(5)}, {lng?.toFixed(5)}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Source: {locSource === 'gps' ? 'browser GPS' : locSource === 'map' ? 'map click' : locSource === 'search' ? 'address search' : 'manual'}
                    {accuracy !== undefined ? ` · accuracy about ${accuracy} m` : ''}
                  </p>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">
                  No location selected yet. Use GPS, search, or click the map.
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Address / landmark" htmlFor="loc-address" className="sm:col-span-2">
                  <Input id="loc-address" value={locFields.address} onChange={(e) => setLocFields((f) => ({ ...f, address: e.target.value }))} placeholder="Street, landmark, building" />
                </Field>
                <Field label="Area / locality" htmlFor="loc-area">
                  <Input id="loc-area" value={locFields.area} onChange={(e) => setLocFields((f) => ({ ...f, area: e.target.value }))} />
                </Field>
                <Field label="District / city" htmlFor="loc-district">
                  <Input id="loc-district" value={locFields.district} onChange={(e) => setLocFields((f) => ({ ...f, district: e.target.value }))} />
                </Field>
                <Field label="State" htmlFor="loc-state">
                  <Input id="loc-state" value={locFields.state} onChange={(e) => setLocFields((f) => ({ ...f, state: e.target.value }))} />
                </Field>
                <Field label="PIN code" htmlFor="loc-pincode">
                  <Input id="loc-pincode" inputMode="numeric" value={locFields.pincode} onChange={(e) => setLocFields((f) => ({ ...f, pincode: e.target.value }))} />
                </Field>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Address search and maps use OpenStreetMap services. The address fields are editable, so you can correct
                or type them if the lookup service is unavailable.
              </p>
            </div>
          </Card>
        </div>

        {/* Summary + submit */}
        <div>
          <Card className="sticky top-20">
            <CardHeader title="Review and submit" description="Nothing is sent until you press Submit." />
            <div className="space-y-3 p-5 text-sm">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Title</p>
                <p className="mt-0.5 font-medium text-navy-900">{title.trim() || 'Not entered yet'}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Category</p>
                  <p className="mt-0.5 text-navy-900">{selectedCategory?.name || 'Not selected'}</p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Priority</p>
                  <p className="mt-0.5 capitalize text-navy-900">{priority}</p>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Department</p>
                <p className="mt-0.5 text-navy-900">{selectedCategory?.department?.name || 'Set by category'}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Location</p>
                {hasLocation ? (
                  <p className="mt-0.5 text-navy-900">
                    <span className="font-mono text-xs">{lat?.toFixed(4)}, {lng?.toFixed(4)}</span>
                    <br />
                    <span className="text-xs text-slate-600">{[locFields.area, locFields.pincode].filter(Boolean).join(' · ') || 'Address details can be added'}</span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-slate-500">Not set</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Photos</p>
                <p className="mt-0.5 text-navy-900">{photos.length} attached</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">AI analysis</p>
                <p className="mt-0.5 text-navy-900">{analysis ? (analysis.source === 'gemini' ? 'Google Gemini' : 'Rule-based fallback') : 'Not used'}</p>
              </div>

              {submitError && <Alert tone="error">{submitError}</Alert>}

              <Button type="submit" size="lg" className="w-full" loading={submitting}>
                {submitting ? 'Submitting complaint…' : 'Submit complaint'} <Send className="h-4 w-4" />
              </Button>
              <p className="text-xs leading-relaxed text-slate-500">
                By submitting you confirm that the details are true to your knowledge. Your complaint will be public,
                but your name and contact details are not shown on public pages.
              </p>
              {analyzing && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Spinner className="h-3.5 w-3.5" /> Analysis in progress…
                </p>
              )}
            </div>
          </Card>
        </div>
      </form>

      <Modal
        open={areaPopupOpen && !!areaCheck}
        title="Complaint already active in this area"
        onClose={() => undefined}
        size="lg"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setSameIssueBlocked(true);
                setAreaPopupOpen(false);
              }}
            >
              Yes, same issue — do not submit
            </Button>
            <Button
              onClick={() => {
                setAreaAcknowledged(true);
                setAreaPopupOpen(false);
              }}
            >
              No, this is a different issue — continue
            </Button>
          </>
        }
      >
        {areaCheck && (
          <div className="space-y-3">
            <Alert tone="warning" title={`${areaCheck.items.length} active complaint${areaCheck.items.length === 1 ? '' : 's'} in ${areaCheck.area}`}>
              This area already has an active complaint. If your problem is the same, do not file a new complaint.
              If your problem is a different issue, choose &ldquo;different issue&rdquo; and continue.
            </Alert>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
              {areaCheck.items.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                  <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                  <span className="min-w-0 flex-1 font-medium text-navy-900">{c.title}</span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">
              You can open these complaints from the <Link to="/app/citizen/area" className="jt-link">My Area</Link> page.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
