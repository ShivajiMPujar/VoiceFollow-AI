import { z } from 'zod';
import { getSupabaseClient } from '../config/supabase.js';
import {
  CreateCustomerSchema,
  MatchCustomerRequestSchema,
} from '../schemas/customerSchema.js';
import { UuidParamSchema } from '../schemas/followUpSchema.js';
import { matchCustomer } from '../services/customerMatchService.js';

export async function listCustomers(req, res, next) {
  try {
    const supabase = getSupabaseClient();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const { data: customers, error } = await supabase
      .from('customers')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) throw error;

    // Fetch follow-up counts per customer (lightweight query)
    const { data: links, error: linkError } = await supabase
      .from('follow_ups')
      .select('customer_id, status');

    if (linkError) throw linkError;

    const countsByCustomer = new Map();
    for (const row of links || []) {
      if (!row.customer_id) continue;
      const entry = countsByCustomer.get(row.customer_id) || { total: 0, pending: 0 };
      entry.total += 1;
      if (row.status === 'pending') entry.pending += 1;
      countsByCustomer.set(row.customer_id, entry);
    }

    let enriched = (customers || []).map((c) => {
      const counts = countsByCustomer.get(c.id) || { total: 0, pending: 0 };
      return {
        ...c,
        outstanding_balance: c.outstanding_balance !== null ? Number(c.outstanding_balance) : null,
        follow_up_count: counts.total,
        pending_follow_up_count: counts.pending,
      };
    });

    if (search) {
      enriched = enriched.filter((c) => {
        const aliasText = Array.isArray(c.aliases) ? c.aliases.join(' ').toLowerCase() : '';
        return (
          c.name.toLowerCase().includes(search) ||
          (c.city || '').toLowerCase().includes(search) ||
          (c.contact_person || '').toLowerCase().includes(search) ||
          aliasText.includes(search)
        );
      });
    }

    res.status(200).json({ customers: enriched, count: enriched.length });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerById(req, res, next) {
  try {
    const idCheck = UuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({
        error: { code: 'INVALID_ID', message: 'Invalid customer ID format.' },
      });
    }

    const supabase = getSupabaseClient();
    const { data: customer, error } = await supabase
      .from('customers')
      .select('*')
      .eq('id', idCheck.data)
      .maybeSingle();

    if (error) throw error;
    if (!customer) {
      return res.status(404).json({
        error: { code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found.' },
      });
    }

    const { data: followUps, error: fuError } = await supabase
      .from('follow_ups')
      .select('*')
      .eq('customer_id', customer.id)
      .order('follow_up_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (fuError) throw fuError;

    res.status(200).json({
      customer: {
        ...customer,
        outstanding_balance:
          customer.outstanding_balance !== null ? Number(customer.outstanding_balance) : null,
      },
      followUps: followUps || [],
    });
  } catch (err) {
    next(err);
  }
}

export async function createCustomer(req, res, next) {
  try {
    const parsed = CreateCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check the customer details.',
          details: z.flattenError(parsed.error).fieldErrors,
        },
      });
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('customers')
      .insert(parsed.data)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          error: {
            code: 'CUSTOMER_UNIQUE_CONFLICT',
            message: 'The database reported a customer identifier conflict. Verify the details and retry.',
          },
        });
      }
      throw error;
    }

    res.status(201).json({ customer: data });
  } catch (err) {
    next(err);
  }
}

export async function matchCustomerEndpoint(req, res, next) {
  try {
    const parsed = MatchCustomerRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid match request.',
          details: z.flattenError(parsed.error).fieldErrors,
        },
      });
    }

    const supabase = getSupabaseClient();
    const { data: customers, error } = await supabase
      .from('customers')
      .select('*')
      .eq('is_active', true);

    if (error) throw error;

    const result = matchCustomer(parsed.data.name, customers || []);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
