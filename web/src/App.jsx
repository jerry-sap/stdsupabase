import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Search, X, Loader2, Users, Image as ImageIcon, Printer, LogOut, Lock, Mail } from "lucide-react";
import { supabase, supabaseConfigError } from "./supabaseClient";

async function compressImageToBlob(file, maxSizeKB = 800) {
  const maxBytes = maxSizeKB * 1024;
  const img = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  let width = img.width;
  let height = img.height;
  const maxDim = 1280;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  let quality = 0.85;
  let blob = null;

  for (let attempt = 0; attempt < 10; attempt++) {
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );

    if (blob && blob.size <= maxBytes) {
      return blob;
    }

    if (quality > 0.35) {
      quality -= 0.15;
    } else {
      width = Math.round(width * 0.75);
      height = Math.round(height * 0.75);
    }
  }

  return blob;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [formData, setFormData] = useState({ sid: "", sname: "", phone: "", image: "" });
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [printStudent, setPrintStudent] = useState(null);

  async function fetchStudents() {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from("student")
      .select("id, sid, sname, phone, image, created_at")
      .order("id", { ascending: true });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setStudents(data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      fetchStudents();
    }
  }, [session]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });
    if (signInError) {
      setLoginError(signInError.message);
    }
    setLoggingIn(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setStudents([]);
  }

  function openCreateModal() {
    setEditingStudent(null);
    setFormData({ sid: "", sname: "", phone: "", image: "" });
    setModalOpen(true);
  }

  function openEditModal(student) {
    setEditingStudent(student);
    setFormData({
      sid: student.sid ? String(student.sid) : "",
      sname: student.sname || "",
      phone: student.phone || "",
      image: student.image || "",
    });
    setModalOpen(true);
  }

  async function handleImageChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const compressedBlob = await compressImageToBlob(file, 800);
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("student-images")
        .upload(fileName, compressedBlob, {
          contentType: "image/jpeg",
          upsert: true,
        });

      if (uploadError) {
        setError(`อัปโหลดรูปไม่สำเร็จ: ${uploadError.message}`);
        return;
      }

      const { data: urlData } = supabase.storage
        .from("student-images")
        .getPublicUrl(fileName);

      setFormData((prev) => ({ ...prev, image: urlData.publicUrl }));
    } catch {
      setError("ไม่สามารถประมวลผลหรืออัปโหลดไฟล์รูปภาพได้");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!formData.sname.trim()) return;

    setSaving(true);
    setError(null);

    const payload = {
      sid: formData.sid.trim() ? Number(formData.sid.trim()) : null,
      sname: formData.sname.trim(),
      phone: formData.phone.trim(),
      image: formData.image || null,
    };

    if (editingStudent) {
      const { error: updateError } = await supabase
        .from("student")
        .update(payload)
        .eq("id", editingStudent.id);

      if (updateError) setError(updateError.message);
    } else {
      const { error: insertError } = await supabase
        .from("student")
        .insert([payload]);

      if (insertError) setError(insertError.message);
    }

    setSaving(false);
    setModalOpen(false);
    await fetchStudents();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);

    const { error: deleteError } = await supabase
      .from("student")
      .delete()
      .eq("id", deleteTarget.id);

    if (deleteError) setError(deleteError.message);

    setDeleting(false);
    setDeleteTarget(null);
    await fetchStudents();
  }

  const filteredStudents = students.filter((s) => {
    const q = search.toLowerCase();
    return (
      (s.sname || "").toLowerCase().includes(q) ||
      (s.phone || "").toLowerCase().includes(q) ||
      String(s.sid || "").includes(q) ||
      String(s.id).includes(q)
    );
  });

  if (supabaseConfigError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-red-200 rounded-2xl shadow-sm max-w-md w-full p-6 text-center">
          <h1 className="text-lg font-bold text-red-700 mb-2">
            การตั้งค่า Supabase ยังไม่สมบูรณ์
          </h1>
          <p className="text-sm text-slate-600">{supabaseConfigError}</p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-emerald-50/40 flex items-center justify-center text-emerald-700 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>กำลังตรวจสอบสิทธิ์การเข้าใช้งาน...</span>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-emerald-50/40 flex items-center justify-center p-4">
        <div className="bg-white border border-emerald-100 rounded-2xl shadow-sm w-full max-w-md p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-emerald-600 text-white rounded-xl shadow-sm">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                เข้าสู่ระบบ
              </h1>
              <p className="text-sm text-slate-500">
                ระบบจัดการข้อมูลนักเรียน • วิทยาลัยเทคนิคระยอง
              </p>
            </div>
          </div>

          {loginError && (
            <div className="mb-4 p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
              เข้าสู่ระบบไม่สำเร็จ: {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                อีเมล
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="69319010007@technicrayong.ac.th"
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                รหัสผ่าน
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium rounded-xl shadow-sm transition cursor-pointer"
            >
              {loggingIn && <Loader2 className="w-4 h-4 animate-spin" />}
              เข้าสู่ระบบ
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-emerald-50/40 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-600 text-white rounded-xl shadow-sm">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                ระบบจัดการข้อมูลนักเรียน
              </h1>
              <p className="text-sm text-slate-500">
                เชื่อมต่อ Supabase (`public.student`) • ทั้งหมด {students.length} คน
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-block text-xs text-slate-500 bg-white border border-slate-200 px-3 py-2 rounded-xl">
              {session.user.email}
            </span>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-xl shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              เพิ่มนักเรียน
            </button>
            <button
              onClick={handleLogout}
              title="ออกจากระบบ"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-sm font-medium rounded-xl shadow-xs transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative mb-6">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาด้วย ID, ชื่อนักเรียน หรือเบอร์โทร..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-emerald-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent shadow-xs"
          />
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
            เกิดข้อผิดพลาด: {error}
          </div>
        )}

        {/* Table */}
        <div className="bg-white border border-emerald-100 rounded-2xl shadow-xs overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>กำลังโหลดข้อมูล...</span>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="text-center py-16 text-slate-500 text-sm">
              ไม่พบข้อมูลนักเรียน
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-emerald-50/70 border-b border-emerald-100 text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                    <th className="py-3.5 px-5">ID</th>
                    <th className="py-3.5 px-5">รูปภาพ</th>
                    <th className="py-3.5 px-5">รหัสนักเรียน (SID)</th>
                    <th className="py-3.5 px-5">ชื่อนักเรียน</th>
                    <th className="py-3.5 px-5">เบอร์โทรศัพท์</th>
                    <th className="py-3.5 px-5">วันที่สร้าง</th>
                    <th className="py-3.5 px-5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStudents.map((student) => (
                    <tr key={student.id} className="hover:bg-slate-50/75 transition">
                      <td className="py-3.5 px-5 font-mono text-slate-500">
                        #{student.id}
                      </td>
                      <td className="py-3.5 px-5">
                        {student.image ? (
                          <img
                            src={student.image}
                            alt={student.sname || "student"}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-slate-700">
                        {student.sid || "-"}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-slate-900">
                        {student.sname || "-"}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600">
                        {student.phone || "-"}
                      </td>
                      <td className="py-3.5 px-5 text-slate-500 text-xs">
                        {new Date(student.created_at).toLocaleString("th-TH")}
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2">
                        <button
                          onClick={() => openEditModal(student)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          แก้ไข
                        </button>
                        <button
                          onClick={() => setDeleteTarget(student)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          ลบ
                        </button>
                        <button
                          onClick={() => setPrintStudent(student)}
                          title="พิมพ์บัตรนักเรียน"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-cyan-700 hover:bg-cyan-50 rounded-lg transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          พิมพ์บัตร
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingStudent ? "แก้ไขข้อมูลนักเรียน" : "เพิ่มนักเรียนใหม่"}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  รหัสนักเรียน 11 หลัก (SID)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{11}"
                  maxLength={11}
                  value={formData.sid}
                  onChange={(e) =>
                    setFormData({ ...formData, sid: e.target.value.replace(/\D/g, "") })
                  }
                  placeholder="เช่น 69319010003"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  ชื่อนักเรียน <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.sname}
                  onChange={(e) =>
                    setFormData({ ...formData, sname: e.target.value })
                  }
                  placeholder="เช่น สมชาย ใจดี"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  เบอร์โทรศัพท์
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  placeholder="เช่น 081-234-5678"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  รูปภาพ (ย่อขนาดไม่เกิน 800KB และอัปโหลดขึ้น Supabase Storage)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingImage}
                  onChange={handleImageChange}
                  className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-sm file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer disabled:opacity-50"
                />
                {uploadingImage && (
                  <p className="mt-2 text-xs text-emerald-600 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    กำลังอัปโหลดรูปภาพ...
                  </p>
                )}
                {formData.image && (
                  <div className="mt-2 flex items-center gap-3">
                    <img
                      src={formData.image}
                      alt="preview"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, image: "" })}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      ลบรูปภาพ
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingStudent ? "บันทึกการแก้ไข" : "เพิ่มข้อมูล"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-2">
              ยืนยันการลบข้อมูล
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              คุณต้องการลบข้อมูลของ{" "}
              <span className="font-semibold text-slate-900">
                {deleteTarget.sname || `#${deleteTarget.id}`}
              </span>{" "}
              ใช่หรือไม่? การกระทำนี้ไม่สามารถย้อนกลับได้
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition cursor-pointer"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                ลบข้อมูล
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Student ID Card Modal */}
      {printStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                ตัวอย่างบัตรนักเรียน (ขนาดบัตร ATM)
              </h2>
              <button
                onClick={() => setPrintStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* ATM Card Preview & Print Area (85.6mm x 53.98mm) */}
            <div className="flex justify-center my-4">
              <div
                id="print-card-area"
                style={{ width: "85.6mm", height: "53.98mm" }}
                className="relative bg-white rounded-xl overflow-hidden shadow-md border border-cyan-200 flex flex-col justify-between select-none"
              >
                {/* Header */}
                <div className="bg-gradient-to-r from-cyan-700 via-teal-600 to-sky-700 px-3.5 py-2 text-white flex items-center justify-between">
                  <span className="text-sm font-bold tracking-wide">
                    วิทยาลัยเทคนิคระยอง
                  </span>
                  <span className="text-[10px] uppercase tracking-wider opacity-90">
                    STUDENT ID
                  </span>
                </div>

                {/* Body */}
                <div className="flex-1 px-3.5 py-2.5 flex items-center gap-3 bg-gradient-to-br from-white via-cyan-50/40 to-sky-50/70">
                  {/* Photo */}
                  <div className="w-[21mm] h-[26mm] rounded-lg overflow-hidden border-2 border-cyan-600/30 bg-slate-100 shrink-0 flex items-center justify-center">
                    {printStudent.image ? (
                      <img
                        src={printStudent.image}
                        alt={printStudent.sname || "student"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-400" />
                    )}
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 space-y-1 text-slate-800">
                    <div>
                      <p className="text-[9px] text-cyan-700 font-semibold uppercase leading-none">
                        รหัสนักเรียน
                      </p>
                      <p className="text-xs font-mono font-bold text-slate-900 truncate">
                        {printStudent.sid || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] text-cyan-700 font-semibold uppercase leading-none">
                        ชื่อ - นามสกุล
                      </p>
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {printStudent.sname || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] text-cyan-700 font-semibold uppercase leading-none">
                        เบอร์โทรศัพท์
                      </p>
                      <p className="text-[11px] font-medium text-slate-700 truncate">
                        {printStudent.phone || "-"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer Accent */}
                <div className="h-1.5 bg-gradient-to-r from-cyan-600 via-teal-500 to-sky-600" />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setPrintStudent(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-medium rounded-xl transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                สั่งพิมพ์บัตร
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
