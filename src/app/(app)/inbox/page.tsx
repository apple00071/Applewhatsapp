'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Send,
  Paperclip,
  FileText,
  StickyNote,
  Search,
  Clock,
  Check,
  CheckCheck,
  AlertCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  ExternalLink,
  Reply,
  Zap,
  Smile,
  Download,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';
import { formatDateTimeIST, cn } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/primitives';

type FilterType = 'all' | 'unread' | 'mine' | 'unassigned' | 'open' | 'pending' | 'resolved' | 'archived';

interface ConversationItem {
  id: string;
  contact_id: string;
  status: string;
  assigned_to: string | null;
  unread_count: number;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_customer_message_at: string | null;
  automation_paused: boolean;
  tags: string[];
  contacts: {
    id: string;
    display_name: string;
    phone_e164: string;
    email?: string | null;
    location?: string | null;
    bhk_config?: string | null;
    interior_requirements?: string | null;
    lead_source?: string | null;
    marketing_consent: boolean;
    opt_out: boolean;
    crm_lead_id?: string | null;
  };
  profiles?: { id: string; full_name: string } | null;
}

interface MessageAttachment {
  id: string;
  storage_path: string | null;
  mime_type: string | null;
  file_name: string | null;
  signed_url?: string | null;
}

interface MessageItem {
  id: string;
  wamid: string | null;
  direction: 'inbound' | 'outbound';
  source: string;
  message_type: string;
  body: string | null;
  template_name: string | null;
  status: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  message_attachments?: MessageAttachment[];
}

const COMMON_EMOJIS = ['👋', '🙏', '🏠', '✨', '👍', '📞', '📅', '✅', '🎉', '🛋️'];

export default function TeamInboxPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [noteMode, setNoteMode] = useState(false);
  const [replyToWamid, setReplyToWamid] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showNewConvModal, setShowNewConvModal] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [selectedTemplate, setSelectedTemplate] = useState('new_lead_welcome');
  const [newConvContactId, setNewConvContactId] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { data: conversations = [], isLoading: listLoading } = useQuery<ConversationItem[]>({
    queryKey: ['conversations', filter, search],
    refetchInterval: 4000,
    queryFn: async () => {
      const res = await fetch(`/api/conversations?filter=${filter}&q=${encodeURIComponent(search)}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const { data: activeThread } = useQuery({
    queryKey: ['conversation-thread', selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 4000,
    queryFn: async () => {
      const res = await fetch(`/api/conversations?conversationId=${selectedId}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data as {
        conversation: ConversationItem;
        messages: MessageItem[];
        notes: Array<{ id: string; body: string; created_at: string; profiles?: { full_name: string } }>;
      };
    },
  });

  const { data: templates = [] } = useQuery<
    Array<{
      id: string;
      name: string;
      language: string;
      status: string;
      components?: Array<{ type: string; text?: string }>;
    }>
  >({
    queryKey: ['templates-list'],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/templates');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const { data: teamMembers = [] } = useQuery<Array<{ id: string; full_name: string }>>({
    queryKey: ['team-list'],
    queryFn: async () => {
      const res = await fetch('/api/team');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const { data: quickReplies = [] } = useQuery<Array<{ id: string; shortcut: string; title: string; body: string }>>({
    queryKey: ['quick-replies'],
    queryFn: async () => {
      const res = await fetch('/api/quick-replies');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const { data: contactsData } = useQuery<{ items: Array<{ id: string; display_name: string; phone_e164: string }> }>({
    queryKey: ['contacts-quick'],
    enabled: showNewConvModal,
    queryFn: async () => {
      const res = await fetch('/api/contacts?pageSize=50');
      const json = await res.json();
      return json.ok ? json.data : { items: [] };
    },
  });

  // Supabase Realtime subscription for live inbox updates
  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;
    try {
      const supabase = createClient();
      channel = supabase
        .channel('inbox-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
          if (selectedId) queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => {
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
        })
        .subscribe();
    } catch {
      // Realtime skipped if env not configured yet
    }
    return () => {
      if (channel) {
        try {
          createClient().removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [queryClient, selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  const activeConv = activeThread?.conversation;
  const windowStatus = useMemo(
    () => getServiceWindowStatus(activeConv?.last_customer_message_at),
    [activeConv?.last_customer_message_at]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !composerText.trim()) return;
    setSending(true);
    try {
      if (noteMode) {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'note', conversationId: selectedId, note: composerText }),
        });
        const json = await res.json();
        if (!json.ok) throw new Error(json.error);
        toast.success('Internal note added');
      } else {
        const res = await fetch('/api/whatsapp/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: selectedId,
            type: 'text',
            body: composerText,
            replyToWamid: replyToWamid ?? undefined,
          }),
        });
        const json = await res.json();
        if (!json.ok) throw new Error(json.error);
        toast.success(json.data?.demo ? 'Message simulated (Demo Mode)' : 'Message sent');
      }
      setComposerText('');
      setReplyToWamid(null);
      queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  const handleSendTemplate = async () => {
    if (!selectedId || !selectedTemplate) return;
    setSending(true);
    try {
      const tpl = templates.find((t) => t.name === selectedTemplate);
      const bodyText = tpl?.components?.find((c) => c.type === 'BODY')?.text ?? '';
      const vars = Array.from(new Set(Array.from(bodyText.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)).map((m) => m[1])));
      const customerName = activeConv?.contacts?.display_name || 'Customer';
      const templateComponents =
        vars.length > 0
          ? [
              {
                type: 'body',
                parameters: vars.map(() => ({ type: 'text', text: customerName })),
              },
            ]
          : [];

      const res = await fetch('/api/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedId,
          type: 'template',
          templateName: selectedTemplate,
          templateLanguage: tpl?.language ?? 'en',
          templateComponents,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('Template message sent');
      setShowTemplateModal(false);
      queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Template send failed');
    } finally {
      setSending(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    setSending(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const upRes = await fetch('/api/whatsapp/media', { method: 'POST', body: form });
      const upJson = await upRes.json();
      if (!upJson.ok) throw new Error(upJson.error);

      const mediaType = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('audio/')
            ? 'audio'
            : 'document';

      const msgRes = await fetch('/api/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedId,
          type: mediaType,
          mediaId: upJson.data.mediaId,
          storagePath: upJson.data.storagePath,
          mimeType: upJson.data.mimeType,
          filename: file.name,
        }),
      });
      const msgJson = await msgRes.json();
      if (!msgJson.ok) throw new Error(msgJson.error);
      toast.success('Media sent');
      queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Media upload failed');
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateConversation = async (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    const res = await fetch('/api/conversations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: selectedId, ...patch }),
    });
    const json = await res.json();
    if (!json.ok) {
      toast.error(json.error);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
  };

  const handleStartNewConversation = async () => {
    if (!newConvContactId) return;
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start_conversation', contactId: newConvContactId }),
    });
    const json = await res.json();
    if (!json.ok) {
      toast.error(json.error);
      return;
    }
    setSelectedId(json.data.id);
    setShowNewConvModal(false);
    setShowTemplateModal(true);
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Team Inbox</h1>
          <p className="text-xs text-[var(--muted-foreground)]">Real-time WhatsApp Cloud API conversations</p>
        </div>
        <Button size="sm" onClick={() => setShowNewConvModal(true)}>
          <Plus className="h-4 w-4" /> New Conversation
        </Button>
      </div>

      {/* Three-panel layout */}
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-12">
        {/* LEFT PANEL — Conversations */}
        <Card className="flex flex-col overflow-hidden lg:col-span-3">
          <div className="border-b border-[var(--border)] p-2.5 space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or phone..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FilterType)}
              className="h-8 text-xs"
            >
              <option value="all">All Conversations</option>
              <option value="unread">Unread</option>
              <option value="mine">Assigned to Me</option>
              <option value="unassigned">Unassigned</option>
              <option value="open">Open</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
              <option value="archived">Archived</option>
            </Select>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]">
            {listLoading ? (
              <div className="p-4 text-xs text-[var(--muted-foreground)]">Loading conversations...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--muted-foreground)]">
                No conversations match this filter.
              </div>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => setSelectedId(conv.id)}
                  className={cn(
                    'w-full p-3 text-left transition-colors hover:bg-[var(--surface-muted)]',
                    selectedId === conv.id && 'bg-[#EAB308]/10 border-l-2 border-[#EAB308]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{conv.contacts?.display_name}</span>
                    {conv.unread_count > 0 && (
                      <Badge variant="success" className="px-1.5 py-0 text-[10px]">
                        {conv.unread_count}
                      </Badge>
                    )}
                  </div>
                  {conv.contacts?.display_name !== conv.contacts?.phone_e164 && (
                    <div className="text-[11px] font-mono text-[var(--muted-foreground)]">
                      {conv.contacts?.phone_e164}
                    </div>
                  )}
                  <div className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]">
                    {conv.last_message_preview ?? 'No messages yet'}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--muted-foreground)]">
                    <span className="uppercase">{conv.status}</span>
                    <span>{conv.last_message_at ? formatDateTimeIST(conv.last_message_at) : ''}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* CENTER PANEL — Conversation Thread */}
        <Card className="flex flex-col overflow-hidden lg:col-span-6">
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                title="Select a conversation"
                description="Choose a customer thread from the left panel or start a new template conversation."
              />
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{activeConv.contacts?.display_name}</span>
                    <Badge variant={windowStatus.isOpen ? 'success' : 'warning'}>
                      <Clock className="h-3 w-3" />
                      {windowStatus.remainingLabel}
                    </Badge>
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">{activeConv.contacts?.phone_e164}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={activeConv.status}
                    onChange={(e) => updateConversation({ status: e.target.value })}
                    className="h-8 w-28 text-xs"
                  >
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="archived">Archived</option>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => updateConversation({ automation_paused: !activeConv.automation_paused })}
                    title="Pause or resume automated chatbot replies"
                  >
                    {activeConv.automation_paused ? (
                      <>
                        <PlayCircle className="h-3.5 w-3.5 text-green-600" /> Resume Bot
                      </>
                    ) : (
                      <>
                        <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause Bot
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--background)]">
                {(activeThread?.messages ?? []).map((msg) => {
                  const isOut = msg.direction === 'outbound';
                  return (
                    <div key={msg.id} className={cn('flex flex-col', isOut ? 'items-end' : 'items-start')}>
                      <div
                        className={cn(
                          'group relative max-w-[78%] rounded-lg px-3 py-2 text-sm shadow-xs',
                          isOut
                            ? 'bg-green-600/15 border border-green-600/25 text-[var(--foreground)]'
                            : 'bg-[var(--surface)] border border-[var(--border)]'
                        )}
                      >
                        {msg.template_name && (
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Template: {msg.template_name}
                          </div>
                        )}
                        {msg.source === 'mobile_app_echo' && (
                          <div className="mb-1 text-[10px] font-medium text-amber-600">
                            Sent via WhatsApp Business App
                          </div>
                        )}
                        <div className="whitespace-pre-wrap break-words">{msg.body}</div>
                        {(msg.message_attachments ?? []).map((att) => {
                          const url = att.signed_url ?? (att.storage_path ? signedUrls[att.storage_path] : undefined);
                          const isImg = att.mime_type?.startsWith('image/');
                          const isVideo = att.mime_type?.startsWith('video/');
                          const isAudio = att.mime_type?.startsWith('audio/');
                          return (
                            <div key={att.id} className="mt-2">
                              {url && isImg ? (
                                <a href={url} target="_blank" rel="noreferrer">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={url} alt={att.file_name ?? 'attachment'} className="max-h-56 rounded border border-[var(--border)]" />
                                </a>
                              ) : url && isVideo ? (
                                <video src={url} controls className="max-h-56 rounded border border-[var(--border)]" />
                              ) : url && isAudio ? (
                                <audio src={url} controls className="max-w-full" />
                              ) : url ? (
                                <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 underline">
                                  <Download className="h-3.5 w-3.5" /> {att.file_name ?? 'Download attachment'}
                                </a>
                              ) : att.storage_path ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await fetch(`/api/whatsapp/media?path=${encodeURIComponent(att.storage_path!)}`);
                                    const json = await res.json();
                                    if (json.ok && json.data?.signedUrl) {
                                      setSignedUrls((prev) => ({ ...prev, [att.storage_path!]: json.data.signedUrl }));
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] hover:bg-[var(--surface-muted)]"
                                >
                                  <Download className="h-3 w-3" /> Load {att.file_name ?? 'Media'}
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                        <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[var(--muted-foreground)]">
                          <span>{formatDateTimeIST(msg.created_at)}</span>
                          {isOut && (
                            <>
                              {msg.status === 'read' && <CheckCheck className="h-3.5 w-3.5 text-blue-500" />}
                              {msg.status === 'delivered' && <CheckCheck className="h-3.5 w-3.5" />}
                              {(msg.status === 'sent' || msg.status === 'accepted') && <Check className="h-3.5 w-3.5" />}
                              {msg.status === 'failed' && (
                                <span title={msg.error_message ?? 'Failed'} className="text-red-500 flex items-center gap-0.5">
                                  <AlertCircle className="h-3.5 w-3.5" /> Failed
                                </span>
                              )}
                            </>
                          )}
                          {msg.wamid && (
                            <>
                              <button
                                onClick={async () => {
                                  const res = await fetch('/api/whatsapp/react', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ conversationId: selectedId, wamid: msg.wamid, emoji: '👍' }),
                                  });
                                  const json = await res.json();
                                  if (!json.ok) toast.error(json.error);
                                  else toast.success('Reacted with 👍');
                                }}
                                className="opacity-0 group-hover:opacity-100 ml-1 hover:text-[var(--foreground)]"
                                title="React 👍"
                              >
                                👍
                              </button>
                              <button
                                onClick={() => setReplyToWamid(msg.wamid)}
                                className="opacity-0 group-hover:opacity-100 ml-1 hover:text-[var(--foreground)]"
                                title="Reply to message"
                              >
                                <Reply className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Internal notes inline */}
                {(activeThread?.notes ?? []).map((note) => (
                  <div key={note.id} className="mx-auto max-w-md rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                    <div className="font-semibold text-amber-800 dark:text-amber-300">
                      Internal Note • {note.profiles?.full_name ?? 'Staff'}
                    </div>
                    <div className="mt-0.5">{note.body}</div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleSend} className="border-t border-[var(--border)] p-3 space-y-2 bg-[var(--surface)]">
                {!windowStatus.isOpen && !noteMode && (
                  <div className="flex items-center justify-between rounded-md bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <span>
                      24-hour customer service window expired. Send an approved template to message this customer.
                    </span>
                    <Button type="button" size="sm" onClick={() => setShowTemplateModal(true)}>
                      <FileText className="h-3.5 w-3.5" /> Send Template
                    </Button>
                  </div>
                )}

                {replyToWamid && (
                  <div className="flex items-center justify-between rounded bg-[var(--surface-muted)] px-2.5 py-1 text-xs">
                    <span>Replying to message {replyToWamid.slice(0, 18)}...</span>
                    <button type="button" onClick={() => setReplyToWamid(null)} className="text-red-500">
                      Cancel
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={noteMode ? 'primary' : 'outline'}
                    onClick={() => setNoteMode((n) => !n)}
                  >
                    <StickyNote className="h-3.5 w-3.5" /> {noteMode ? 'Note Mode' : 'Internal Note'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowTemplateModal(true)}
                  >
                    <FileText className="h-3.5 w-3.5" /> Template
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!windowStatus.isOpen}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip className="h-3.5 w-3.5" /> Attach
                  </Button>
                  <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileUpload} />
                  <div className="relative">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowQuickReplies((s) => !s);
                        setShowEmojis(false);
                      }}
                    >
                      <Zap className="h-3.5 w-3.5" /> Quick Replies
                    </Button>
                    {showQuickReplies && (
                      <div className="absolute bottom-9 left-0 z-30 w-64 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg space-y-1">
                        {quickReplies.length === 0 ? (
                          <div className="p-2 text-xs text-[var(--muted-foreground)]">No saved replies yet.</div>
                        ) : (
                          quickReplies.map((qr) => (
                            <button
                              key={qr.id}
                              type="button"
                              onClick={() => {
                                setComposerText(qr.body);
                                setShowQuickReplies(false);
                              }}
                              className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--surface-muted)]"
                            >
                              <div className="font-mono font-semibold text-[#CA8A04]">{qr.shortcut}</div>
                              <div className="truncate text-[var(--muted-foreground)]">{qr.title}</div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  <div className="relative">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowEmojis((s) => !s);
                        setShowQuickReplies(false);
                      }}
                    >
                      <Smile className="h-3.5 w-3.5" />
                    </Button>
                    {showEmojis && (
                      <div className="absolute bottom-9 left-0 z-30 flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg">
                        {COMMON_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setComposerText((prev) => prev + em);
                              setShowEmojis(false);
                            }}
                            className="rounded p-1 text-base hover:bg-[var(--surface-muted)]"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <Textarea
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    disabled={!windowStatus.isOpen && !noteMode}
                    placeholder={
                      noteMode
                        ? 'Write an internal team note (not sent to customer)...'
                        : windowStatus.isOpen
                          ? 'Type a WhatsApp message...'
                          : 'Free-form messaging disabled (24h window closed)'
                    }
                    className="min-h-[44px] max-h-28 resize-none"
                  />
                  <Button
                    type="submit"
                    variant={noteMode ? 'primary' : 'whatsapp'}
                    disabled={sending || !composerText.trim() || (!windowStatus.isOpen && !noteMode)}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </>
          )}
        </Card>

        {/* RIGHT PANEL — Customer Details */}
        <Card className="flex flex-col overflow-y-auto p-4 lg:col-span-3">
          {!activeConv ? (
            <p className="text-xs text-[var(--muted-foreground)]">Customer details will appear here.</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-semibold">{activeConv.contacts?.display_name}</h3>
                <p className="text-[var(--muted-foreground)]">{activeConv.contacts?.phone_e164}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge variant={activeConv.contacts?.marketing_consent ? 'success' : 'outline'}>
                    {activeConv.contacts?.marketing_consent ? 'Opted In' : 'No Marketing Consent'}
                  </Badge>
                  {activeConv.contacts?.opt_out && <Badge variant="danger">Opted Out</Badge>}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[var(--muted-foreground)]">Assigned Sales Executive</label>
                <Select
                  value={activeConv.assigned_to ?? ''}
                  onChange={(e) => updateConversation({ assigned_to: e.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <div>
                  <span className="text-[var(--muted-foreground)]">Email:</span>{' '}
                  <span>{activeConv.contacts?.email || '—'}</span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">Property Location:</span>{' '}
                  <span>{activeConv.contacts?.location || '—'}</span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">BHK Config:</span>{' '}
                  <span>{activeConv.contacts?.bhk_config || '—'}</span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">Requirements:</span>{' '}
                  <span>{activeConv.contacts?.interior_requirements || '—'}</span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">Lead Source:</span>{' '}
                  <span>{activeConv.contacts?.lead_source || '—'}</span>
                </div>
              </div>

              <div className="border-t border-[var(--border)] pt-3 space-y-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={async () => {
                    const res = await fetch('/api/crm/sync', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'push_lead', contactId: activeConv.contacts.id }),
                    });
                    const json = await res.json();
                    if (!json.ok) return toast.error(json.error);
                    toast.success(`Synced to CRM (${json.data.attachmentsCount} file(s) attached)`);
                    queryClient.invalidateQueries({ queryKey: ['conversation-thread', selectedId] });
                  }}
                >
                  Sync Lead & Media to CRM
                </Button>
                {activeConv.contacts?.crm_lead_id && (
                  <a
                    href={`https://app.appleinteriors.in/leads/${activeConv.contacts.crm_lead_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CA8A04] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> View in Apple Interiors CRM
                  </a>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Template Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-semibold">Send Approved Template</h3>
            <Select value={selectedTemplate} onChange={(e) => setSelectedTemplate(e.target.value)}>
              {templates
                .filter((t) => t.status === 'APPROVED')
                .map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name} ({t.language})
                  </option>
                ))}
            </Select>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowTemplateModal(false)}>
                Cancel
              </Button>
              <Button variant="whatsapp" onClick={handleSendTemplate} disabled={sending}>
                Send Template
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* New Conversation Modal */}
      {showNewConvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-semibold">Start New Conversation</h3>
            <Select value={newConvContactId} onChange={(e) => setNewConvContactId(e.target.value)}>
              <option value="">Select a contact...</option>
              {(contactsData?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.display_name} ({c.phone_e164})
                </option>
              ))}
            </Select>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowNewConvModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleStartNewConversation} disabled={!newConvContactId}>
                Open & Choose Template
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
