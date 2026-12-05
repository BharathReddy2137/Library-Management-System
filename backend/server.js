
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';

// ---------------------------------------------
// ENVIRONMENT CONFIGURATION
// ---------------------------------------------

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in backend/.env'
  );
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 5000;

const allowedOrigins = (
  process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
)
  .split(',')
  .map(value => value.trim());

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Origin not allowed by CORS'));
  }
}));

app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------
// SUPABASE ADMIN CLIENT
// ---------------------------------------------

const adminDb = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

// ---------------------------------------------
// ERROR HANDLER HELPER
// ---------------------------------------------

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// ---------------------------------------------
// AUTHENTICATION MIDDLEWARE
// ---------------------------------------------

const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';

  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      error: 'Missing Bearer token'
    });
  }

  const { data, error } = await adminDb.auth.getUser(token);

  if (error || !data?.user) {
    return res.status(401).json({
      error: 'Invalid or expired session'
    });
  }

  const { data: profile, error: profileError } = await adminDb
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', data.user.id)
    .single();

  if (profileError || !profile) {
    return res.status(403).json({
      error: 'User profile not found'
    });
  }

  req.user = {
    id: data.user.id,
    email: data.user.email,
    ...profile
  };

  next();
});

// ---------------------------------------------
// ADMIN AUTHORIZATION
// ---------------------------------------------

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({
      error: 'Admin access required'
    });
  }

  next();
};

// ---------------------------------------------
// HEALTH CHECK
// ---------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    message: 'Library Management API is running'
  });
});

// All routes below require authentication.
app.use('/api', authenticate);

// ---------------------------------------------
// CURRENT USER
// ---------------------------------------------

app.get('/api/me', (req, res) => {
  res.json({
    user: req.user
  });
});

// ---------------------------------------------
// ADMIN DASHBOARD
// ---------------------------------------------

app.get(
  '/api/dashboard',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const [
      books,
      students,
      active,
      overdue
    ] = await Promise.all([
      adminDb
        .from('books')
        .select('id', { count: 'exact', head: true }),

      adminDb
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'student'),

      adminDb
        .from('borrow_records')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'issued'),

      adminDb
        .from('borrow_records')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'issued')
        .lt('due_at', new Date().toISOString())
    ]);

    for (const result of [books, students, active, overdue]) {
      if (result.error) throw result.error;
    }

    res.json({
      totalBooks: books.count || 0,
      totalStudents: students.count || 0,
      issuedBooks: active.count || 0,
      overdueBooks: overdue.count || 0
    });
  })
);

// ---------------------------------------------
// GET BOOKS
// ---------------------------------------------

app.get(
  '/api/books',
  asyncHandler(async (req, res) => {
    let query = adminDb
      .from('books')
      .select('*')
      .order('created_at', { ascending: false });

    if (req.query.search) {
      const search = String(req.query.search)
        .replace(/[(),]/g, ' ');

      query = query.or(
        `title.ilike.%${search}%,author.ilike.%${search}%,category.ilike.%${search}%`
      );
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json({
      books: data
    });
  })
);

// ---------------------------------------------
// ADD BOOK
// ---------------------------------------------

app.post(
  '/api/books',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      title,
      author,
      isbn,
      category,
      total_copies,
      shelf_location,
      cover_url
    } = req.body;

    if (!title?.trim() || !author?.trim()) {
      return res.status(400).json({
        error: 'Title and author are required'
      });
    }

    const total = Number(total_copies);

    if (!Number.isInteger(total) || total < 0) {
      return res.status(400).json({
        error: 'Total copies must be a non-negative whole number'
      });
    }

    const { data, error } = await adminDb
      .from('books')
      .insert({
        title: title.trim(),
        author: author.trim(),
        isbn: isbn || null,
        category: category || 'General',
        total_copies: total,
        available_copies: total,
        shelf_location: shelf_location || null,
        cover_url: cover_url || null
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      book: data
    });
  })
);

// ---------------------------------------------
// UPDATE BOOK
// ---------------------------------------------

app.put(
  '/api/books/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const allowed = [
      'title',
      'author',
      'isbn',
      'category',
      'total_copies',
      'shelf_location',
      'cover_url'
    ];

    const updates = Object.fromEntries(
      Object.entries(req.body)
        .filter(([key]) => allowed.includes(key))
    );

    const { data: oldBook, error: oldError } = await adminDb
      .from('books')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (oldError) throw oldError;

    if (updates.total_copies !== undefined) {
      const borrowed =
        oldBook.total_copies - oldBook.available_copies;

      updates.total_copies = Number(updates.total_copies);

      if (
        !Number.isInteger(updates.total_copies) ||
        updates.total_copies < borrowed
      ) {
        return res.status(400).json({
          error: `At least ${borrowed} copies are currently issued`
        });
      }

      updates.available_copies =
        updates.total_copies - borrowed;
    }

    updates.updated_at = new Date().toISOString();

    const { data, error } = await adminDb
      .from('books')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      book: data
    });
  })
);

// ---------------------------------------------
// DELETE BOOK
// ---------------------------------------------

app.delete(
  '/api/books/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { count, error: countError } = await adminDb
      .from('borrow_records')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', req.params.id);

    if (countError) throw countError;

    if (count > 0) {
      return res.status(400).json({
        error: 'This book has borrowing history and cannot be deleted. Set its copies to zero instead.'
      });
    }

    const { error } = await adminDb
      .from('books')
      .delete()
      .eq('id', req.params.id);

    if (error) throw error;

    res.json({
      message: 'Book deleted successfully'
    });
  })
);

// ---------------------------------------------
// GET STUDENTS
// ---------------------------------------------

app.get(
  '/api/students',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const { data, error } = await adminDb
      .from('profiles')
      .select('id, full_name, role, created_at')
      .eq('role', 'student')
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({
      students: data
    });
  })
);

// ---------------------------------------------
// GET BORROWING RECORDS
// ---------------------------------------------

app.get(
  '/api/records',
  asyncHandler(async (req, res) => {
    let query = adminDb
      .from('borrow_records')
      .select(`
        *,
        books(id, title, author),
        profiles!borrow_records_student_id_fkey(id, full_name)
      `)
      .order('issued_at', { ascending: false });

    // Students can only see their own records.
    if (req.user.role !== 'admin') {
      query = query.eq('student_id', req.user.id);
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json({
      records: data
    });
  })
);

// ---------------------------------------------
// ISSUE BOOK
// ---------------------------------------------

app.post(
  '/api/records/issue',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      student_id,
      book_id,
      due_at
    } = req.body;

    const dueDate = new Date(due_at);

    if (
      !student_id ||
      !book_id ||
      !due_at ||
      Number.isNaN(dueDate.getTime()) ||
      dueDate <= new Date()
    ) {
      return res.status(400).json({
        error: 'Choose a student, book and future due date'
      });
    }

    const { data: book, error: bookError } = await adminDb
      .from('books')
      .select('*')
      .eq('id', book_id)
      .single();

    if (bookError) throw bookError;

    if (book.available_copies < 1) {
      return res.status(400).json({
        error: 'No copies are currently available'
      });
    }

    const { data: student, error: studentError } = await adminDb
      .from('profiles')
      .select('id')
      .eq('id', student_id)
      .eq('role', 'student')
      .single();

    if (studentError || !student) {
      return res.status(400).json({
        error: 'Select a valid student account'
      });
    }

    const { data: record, error } = await adminDb
      .from('borrow_records')
      .insert({
        student_id,
        book_id,
        due_at: dueDate.toISOString(),
        issued_by: req.user.id
      })
      .select()
      .single();

    if (error) throw error;

    const { error: updateError } = await adminDb
      .from('books')
      .update({
        available_copies: book.available_copies - 1
      })
      .eq('id', book_id);

    if (updateError) throw updateError;

    res.status(201).json({
      record
    });
  })
);

// ---------------------------------------------
// RETURN BOOK - TRANSACTIONAL DATABASE FUNCTION
// ---------------------------------------------

app.post(
  '/api/records/:id/return',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const recordId = req.params.id;

    // Validate UUID format.
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(recordId)) {
      return res.status(400).json({
        error: 'Invalid borrowing record ID'
      });
    }

    // Call the PostgreSQL function.
    // Both database updates happen in one transaction.
    const { data, error } = await adminDb.rpc(
      'return_library_book',
      {
        p_record_id: recordId
      }
    );

    if (error) {
      console.error('Return book database error:', error);

      const message = error.message || '';

      if (message.includes('Borrowing record not found')) {
        return res.status(404).json({
          error: 'Borrowing record not found'
        });
      }

      if (
        message.includes('already returned') ||
        message.includes('not currently issued')
      ) {
        return res.status(400).json({
          error: message
        });
      }

      if (message.includes('Book not found')) {
        return res.status(404).json({
          error: 'Book not found'
        });
      }

      throw error;
    }

    res.json({
      message: 'Book returned successfully',
      result: data
    });
  })
);

// ---------------------------------------------
// GLOBAL ERROR HANDLER
// ---------------------------------------------

app.use((err, _req, res, _next) => {
  console.error('Backend error:', err);

  res.status(500).json({
    error: err.message || 'Internal server error'
  });
});

// ---------------------------------------------
// START SERVER
// ---------------------------------------------

app.listen(port, () => {
  console.log(
    `Library API running on http://localhost:${port}`
  );
});
