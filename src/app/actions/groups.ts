"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";

const uuid = z.string().uuid();
const groupForm = z.object({
  name: z.string().trim().min(1).max(60),
  who_can_post: z.enum(["all", "coach"]).default("all"),
  auto_add: z.boolean(),
});

function refreshCoach(id?: string) {
  revalidatePath("/coach");
  revalidatePath("/coach/messages");
  revalidatePath("/coach/messages/groups");
  if (id) revalidatePath(`/coach/messages/groups/${id}`);
}

function ids(form: FormData) {
  return form
    .getAll("member")
    .map(String)
    .filter((v) => uuid.safeParse(v).success);
}

// ---------- coach: groups and members ----------

export async function createGroup(form: FormData) {
  const { supabase } = await requireCoach();
  const d = groupForm.safeParse({ name: form.get("name") ?? "", who_can_post: form.get("who_can_post") || "all", auto_add: form.get("auto_add") === "on" });
  if (!d.success) redirect("/coach/messages/groups?err=name");
  const { data: g, error } = await supabase.from("chat_groups").insert(d.data).select("id").single();
  if (error || !g) redirect("/coach/messages/groups?err=save");
  const members = ids(form);
  if (members.length) await supabase.from("chat_group_members").insert(members.map((client_id) => ({ group_id: g.id, client_id })));
  refreshCoach();
  redirect(`/coach/messages/groups/${g.id}`);
}

export async function updateGroup(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const d = groupForm.safeParse({ name: form.get("name") ?? "", who_can_post: form.get("who_can_post") || "all", auto_add: form.get("auto_add") === "on" });
  if (!id.success) redirect("/coach/messages/groups");
  if (!d.success) redirect(`/coach/messages/groups/${id.data}?err=name`);
  await supabase.from("chat_groups").update(d.data).eq("id", id.data);
  refreshCoach(id.data);
  redirect(`/coach/messages/groups/${id.data}`);
}

export async function deleteGroup(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) {
    const { data: files } = await supabase.from("group_messages").select("attachment_path").eq("group_id", id.data).not("attachment_path", "is", null);
    const paths = (files ?? []).map((f) => f.attachment_path).filter((p): p is string => !!p);
    if (paths.length) await supabase.storage.from("group-files").remove(paths);
    await supabase.from("chat_groups").delete().eq("id", id.data);
  }
  refreshCoach();
  redirect("/coach/messages/groups");
}

export async function addMembers(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/messages/groups");
  const members = ids(form);
  if (members.length)
    await supabase.from("chat_group_members").upsert(
      members.map((client_id) => ({ group_id: id.data, client_id })),
      { onConflict: "group_id,client_id", ignoreDuplicates: true },
    );
  refreshCoach(id.data);
  redirect(`/coach/messages/groups/${id.data}`);
}

export async function setMemberMuted(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const client = uuid.safeParse(form.get("client_id"));
  if (!id.success || !client.success) redirect("/coach/messages/groups");
  await supabase.from("chat_group_members").update({ muted: form.get("muted") === "1" }).eq("group_id", id.data).eq("client_id", client.data);
  refreshCoach(id.data);
  redirect(`/coach/messages/groups/${id.data}`);
}

export async function removeMember(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const client = uuid.safeParse(form.get("client_id"));
  if (!id.success || !client.success) redirect("/coach/messages/groups");
  await supabase.from("chat_group_members").delete().eq("group_id", id.data).eq("client_id", client.data);
  refreshCoach(id.data);
  redirect(`/coach/messages/groups/${id.data}`);
}

// ---------- both sides: posting and reading ----------

const postInput = z.object({
  groupId: uuid,
  body: z.string().trim().max(4000).nullable(),
  attachment_path: z.string().max(300).nullable(),
  attachment_type: z.enum(["image", "video"]).nullable(),
});

export async function sendGroupMessage(input: z.input<typeof postInput>): Promise<{ error?: string }> {
  const { supabase, user, profile } = await requireProfile();
  const p = postInput.safeParse(input);
  if (!p.success) return { error: "Couldn't send that." };
  const { groupId, body, attachment_path, attachment_type } = p.data;
  if (!body && !attachment_path) return { error: "Write something first." };
  if (attachment_path && (!attachment_path.startsWith(`${groupId}/`) || attachment_path.includes("..") || !attachment_type)) return { error: "That file couldn't be attached." };
  const { error } = await supabase.from("group_messages").insert({ group_id: groupId, sender_id: user.id, body: body || null, attachment_path, attachment_type });
  if (error) return { error: "Couldn't send that. You might not be able to post in this group right now." };
  if (profile.role === "coach") {
    // Your own post means you've seen everything up to now.
    await supabase.from("chat_groups").update({ coach_read_at: new Date().toISOString() }).eq("id", groupId);
    refreshCoach(groupId);
  } else revalidatePath(`/app/messages/groups/${groupId}`);
  return {};
}

export async function markGroupRead(groupId: string) {
  const { supabase, user, profile } = await requireProfile();
  if (!uuid.safeParse(groupId).success) return;
  const now = new Date().toISOString();
  if (profile.role === "coach") {
    await supabase.from("chat_groups").update({ coach_read_at: now }).eq("id", groupId);
    revalidatePath("/coach");
    revalidatePath("/coach/messages");
    revalidatePath("/coach/messages/groups");
  } else {
    await supabase.from("chat_group_members").update({ last_read_at: now }).eq("group_id", groupId).eq("client_id", user.id);
    revalidatePath("/app/messages");
  }
}

export async function deleteGroupMessage(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't delete that." };
  const { data: m } = await supabase.from("group_messages").select("attachment_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("group_messages").delete().eq("id", id);
  if (error) return { error: "Couldn't delete that." };
  if (m?.attachment_path) await supabase.storage.from("group-files").remove([m.attachment_path]);
  return {};
}

export async function flagGroupMessage(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't flag that." };
  const { error } = await supabase.rpc("flag_group_message", { msg: id });
  if (error) return { error: "Couldn't flag that. Please try again." };
  return {};
}

export async function leaveGroup(form: FormData) {
  const { supabase, user, profile } = await requireProfile();
  const id = uuid.safeParse(form.get("id"));
  if (id.success && profile.role !== "coach") await supabase.from("chat_group_members").delete().eq("group_id", id.data).eq("client_id", user.id);
  revalidatePath("/app/messages");
  redirect("/app/messages");
}
