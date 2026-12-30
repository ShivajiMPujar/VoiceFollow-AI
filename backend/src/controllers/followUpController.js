import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  CreateFollowUpSchema,
  UpdateFollowUpSchema,
  UuidParamSchema,
} from '../schemas/followUpSchema.js';
import { computeFollowUpBucket, getTodayDateString } from '../utils/dateHelpers.js';

function enrichFollowUp(row, todayIST) {
  return {
    ...row,
    promised_amount: row.promised_amount !== null ? Number(row.promised_amount) : null,
    outstanding_amount_mentioned:
      row.outstanding_amount_mentioned !== null ? Number(row.outstanding_amount_mentioned) : null,
    paid_amount_mentioned:
      row.paid_amount_mentioned !== null ? Number(row.paid_amount_mentioned) : null,
    bucket: computeFollowUpBucket(row.follow_up_date, row.status, todayIST),
    is_overdue:
      row.status === 'pending' && Boolean(row.follow_up_date) && row.follow_up_date < todayIST,
  };
}

export async function listFollowUps(req, res, next) {
  try {
    const supabase = getSupabaseClient();
    const todayIST = getTodayDateString(env.APP_TIMEZONE);

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const bucketFilter = typeof req.query.bucket === 'string' ? req.query.bucket.trim() : '';
    const customerIdFilter =
      typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    // Always sort chronologically ascending by follow_up_date, undated records LAST
    const { data, error } = await supabase
      .from('follow_ups')
      .select(`
        *,
        customer:customers (
          id,
          name,
          contact_person,
          city,
          phone,
          outstanding_balance
        )
      `)
      .order('follow_up_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) throw error;

    const allRows = (data || []).map((row) => enrichFollowUp(row, todayIST));

    // Calculate live summary KPIs across ALL real saved records (never filtered out)
    const summary = {
      total: allRows.length,
      pending: 0,
      overdue: 0,
      today: 0,
      upcoming: 0,
      noDate: 0,
      completed: 0,
      cancelled: 0,
      totalPromisedPending: 0,
    };

    for (const row of allRows) {
      if (row.status === 'pending') {
        summary.pending += 1;
        if (row.promised_amount !== null) {
          summary.totalPromisedPending += row.promised_amount;
        }
      }
      if (row.bucket === 'overdue') summary.overdue += 1;
      else if (row.bucket === 'today') summary.today += 1;
      else if (row.bucket === 'upcoming') summary.upcoming += 1;
      else if (row.bucket === 'no_date') summary.noDate += 1;
      else if (row.bucket === 'completed') summary.completed += 1;
      else if (row.bucket === 'cancelled') summary.cancelled += 1;
    }

    let filtered = allRows;

    if (statusFilter && ['pending', 'completed', 'cancelled'].includes(statusFilter)) {
      filtered = filtered.filter((r) => r.status === statusFilter);
    }

    if (
      bucketFilter &&
      ['overdue', 'today', 'upcoming', 'no_date', 'completed', 'cancelled'].includes(bucketFilter)
    ) {
      filtered = filtered.filter((r) => r.bucket === bucketFilter);
    }

    if (customerIdFilter && UuidParamSchema.safeParse(customerIdFilter).success) {
      filtered = filtered.filter((r) => r.customer_id === customerIdFilter);
    }

    if (search) {
      filtered = filtered.filter((r) => {
        const customerName = (r.customer?.name || '').toLowerCase();
        const spokenName = (r.spoken_customer_name || '').toLowerCase();
        const summaryText = (r.agreement_summary || '').toLowerCase();
        const transcriptText = (r.edited_transcript || '').toLowerCase();
        const notesText = (r.notes || '').toLowerCase();
        return (
          customerName.includes(search) ||
          spokenName.includes(search) ||
          summaryText.includes(search) ||
          transcriptText.includes(search) ||
          notesText.includes(search)
        );
      });
    }

    res.status(200).json({
      followUps: filtered,
      summary,
      todayIST,
    });
  } catch (err) {
    next(err);
  }
}

export async function getFollowUpById(req, res, next) {
  try {
    const idCheck = UuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({
        error: { code: 'INVALID_ID', message: 'Invalid follow-up ID format.' },
      });
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('follow_ups')
      .select(`
        *,
        customer:customers (
          id,
          name,
          contact_person,
          city,
          phone,
          outstanding_balance
        )
      `)
      .eq('id', idCheck.data)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        error: { code: 'FOLLOW_UP_NOT_FOUND', message: 'Follow-up not found.' },
      });
    }

    res.status(200).json({
      followUp: enrichFollowUp(data, getTodayDateString(env.APP_TIMEZONE)),
    });
  } catch (err) {
    next(err);
  }
}

export async function createFollowUp(req, res, next) {
  try {
    const parsed = CreateFollowUpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the highlighted follow-up fields before saving.',
          details: z.flattenError(parsed.error).fieldErrors,
        },
      });
    }

    const supabase = getSupabaseClient();
    const payload = parsed.data;

    // Verify referenced customer exists if customer_id is provided
    if (payload.customer_id) {
      const { data: customer, error: custErr } = await supabase
        .from('customers')
        .select('id')
        .eq('id', payload.customer_id)
        .maybeSingle();
      if (custErr) throw custErr;
      if (!customer) {
        return res.status(400).json({
          error: {
            code: 'CUSTOMER_NOT_FOUND',
            message: 'The selected customer does not exist.',
          },
        });
      }
    }

    const { data, error } = await supabase
      .from('follow_ups')
      .insert(payload)
      .select(`
        *,
        customer:customers (
          id,
          name,
          contact_person,
          city,
          phone,
          outstanding_balance
        )
      `)
      .single();

    if (error) throw error;

    res.status(201).json({
      followUp: enrichFollowUp(data, getTodayDateString(env.APP_TIMEZONE)),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateFollowUp(req, res, next) {
  try {
    const idCheck = UuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({
        error: { code: 'INVALID_ID', message: 'Invalid follow-up ID format.' },
      });
    }

    const parsed = UpdateFollowUpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid follow-up update fields.',
          details: z.flattenError(parsed.error).fieldErrors,
        },
      });
    }

    const supabase = getSupabaseClient();
    const payload = parsed.data;

    if (payload.customer_id) {
      const { data: customer, error: custErr } = await supabase
        .from('customers')
        .select('id')
        .eq('id', payload.customer_id)
        .maybeSingle();
      if (custErr) throw custErr;
      if (!customer) {
        return res.status(400).json({
          error: {
            code: 'CUSTOMER_NOT_FOUND',
            message: 'The selected customer does not exist.',
          },
        });
      }
    }

    const { data, error } = await supabase
      .from('follow_ups')
      .update(payload)
      .eq('id', idCheck.data)
      .select(`
        *,
        customer:customers (
          id,
          name,
          contact_person,
          city,
          phone,
          outstanding_balance
        )
      `)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        error: { code: 'FOLLOW_UP_NOT_FOUND', message: 'Follow-up not found.' },
      });
    }

    res.status(200).json({
      followUp: enrichFollowUp(data, getTodayDateString(env.APP_TIMEZONE)),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteFollowUp(req, res, next) {
  try {
    const idCheck = UuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({
        error: { code: 'INVALID_ID', message: 'Invalid follow-up ID format.' },
      });
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('follow_ups')
      .delete()
      .eq('id', idCheck.data)
      .select('id')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        error: { code: 'FOLLOW_UP_NOT_FOUND', message: 'Follow-up not found.' },
      });
    }

    res.status(200).json({ deletedId: data.id });
  } catch (err) {
    next(err);
  }
}
