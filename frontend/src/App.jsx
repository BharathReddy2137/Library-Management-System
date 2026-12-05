
import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import { api } from './services/api';

import {
  BookOpen,
  LayoutDashboard,
  Library,
  Users,
  ArrowLeftRight,
  ClipboardList,
  LogOut,
  Search,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  X,
  Menu,
  Leaf,
  BookMarked,
  ShieldCheck,
  GraduationCap,
  Clock,
  BookCheck
} from 'lucide-react';

// ---------------------------------------------
// DEFAULT VALUES
// ---------------------------------------------

const emptyBook = {
  title: '',
  author: '',
  isbn: '',
  category: 'General',
  total_copies: 1,
  shelf_location: '',
  cover_url: ''
};

// Correct local date calculation: 14 days from today.
const dateInput = () => {
  const date = new Date();
  date.setDate(date.getDate() + 14);

  const offset = date.getTimezoneOffset();

  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 16);
};

// ---------------------------------------------
// MAIN APPLICATION
// ---------------------------------------------

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);

  const [authMode, setAuthMode] = useState('login');
  const [accountType, setAccountType] = useState('student');

  const [authForm, setAuthForm] = useState({
    full_name: '',
    email: '',
    password: ''
  });

  const [authBusy, setAuthBusy] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);

  const [page, setPage] = useState('dashboard');

  const [data, setData] = useState({
    books: [],
    students: [],
    records: [],
    stats: {}
  });

  const [search, setSearch] = useState('');

  const [modal, setModal] = useState('');
  const [editing, setEditing] = useState(null);

  const [bookForm, setBookForm] = useState(emptyBook);

  const [issueForm, setIssueForm] = useState({
    student_id: '',
    book_id: '',
    due_at: dateInput()
  });

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  const isAdmin = profile?.role === 'admin';
  const isStudent = profile?.role === 'student';

  // ---------------------------------------------
  // RESTORE LOGIN SESSION
  // ---------------------------------------------

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        setNotice(error.message);
      }

      setSession(data?.session || null);
      setAuthChecking(false);
    }

    restoreSession();

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (mounted) {
          setSession(nextSession);
        }
      });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // ---------------------------------------------
  // VERIFY USER ROLE THROUGH BACKEND
  // ---------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function verifyUser() {
      if (!session) {
        setProfile(null);
        return;
      }

      setProfile(null);
      setNotice('');

      try {
        const result = await api('/me');

        if (cancelled) return;

        if (
          !result.user ||
          !['admin', 'student'].includes(result.user.role)
        ) {
          throw new Error(
            'Your account does not have a valid library role.'
          );
        }

        setProfile(result.user);
        setPage('dashboard');
      } catch (error) {
        if (!cancelled) {
          setNotice(
            error.message || 'Unable to verify your account.'
          );

          await supabase.auth.signOut();

          setSession(null);
          setProfile(null);
        }
      }
    }

    verifyUser();

    return () => {
      cancelled = true;
    };
  }, [session]);

  // ---------------------------------------------
  // LOAD DATA ACCORDING TO USER ROLE
  // ---------------------------------------------

  useEffect(() => {
    if (!profile) return;

    if (profile.role === 'admin') {
      refreshAdmin();
    } else if (profile.role === 'student') {
      refreshStudent();
    }
  }, [profile]);

  // ADMIN DATA
  async function refreshAdmin() {
    try {
      const [
        booksRes,
        recordsRes,
        statsRes,
        studentsRes
      ] = await Promise.all([
        api('/books'),
        api('/records'),
        api('/dashboard'),
        api('/students')
      ]);

      setData({
        books: booksRes.books || [],
        records: recordsRes.records || [],
        stats: statsRes || {},
        students: studentsRes.students || []
      });
    } catch (error) {
      setNotice(error.message || 'Unable to load admin information.');
    }
  }

  // STUDENT DATA
  async function refreshStudent() {
    try {
      const [booksRes, recordsRes] = await Promise.all([
        api('/books'),
        api('/records')
      ]);

      setData({
        books: booksRes.books || [],
        records: recordsRes.records || [],
        stats: {},
        students: []
      });
    } catch (error) {
      setNotice(
        error.message ||
        'Unable to load your library information.'
      );
    }
  }

  // ---------------------------------------------
  // LOGIN AND STUDENT REGISTRATION
  // ---------------------------------------------

  async function submitAuth(e) {
    e.preventDefault();

    setAuthBusy(true);
    setNotice('');

    try {
      // STUDENT REGISTRATION
      if (authMode === 'signup') {
        if (accountType !== 'student') {
          throw new Error(
            'Only students can create accounts.'
          );
        }

        if (!authForm.full_name.trim()) {
          throw new Error('Please enter your full name.');
        }

        const { data, error } = await supabase.auth.signUp({
          email: authForm.email.trim(),
          password: authForm.password,

          options: {
            data: {
              full_name: authForm.full_name.trim()
            }
          }
        });

        if (error) throw error;

        if (!data.session) {
          setNotice(
            'Registration successful. Please verify your email, then log in.'
          );
        } else {
          setNotice(
            'Student account created successfully.'
          );
        }

        setAuthMode('login');

        setAuthForm({
          full_name: '',
          email: authForm.email,
          password: ''
        });
      }

      // LOGIN
      else {
        const { error } =
          await supabase.auth.signInWithPassword({
            email: authForm.email.trim(),
            password: authForm.password
          });

        if (error) throw error;
      }
    } catch (error) {
      setNotice(error.message || 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  // ---------------------------------------------
  // LOGOUT
  // ---------------------------------------------

  async function signOut() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setNotice(error.message);
      return;
    }

    setSession(null);
    setProfile(null);
    setPage('dashboard');
    setNotice('');

    setData({
      books: [],
      students: [],
      records: [],
      stats: {}
    });
  }

  // ---------------------------------------------
  // ADMIN: ADD OR EDIT BOOK
  // ---------------------------------------------

  async function saveBook(e) {
    e.preventDefault();

    setBusy(true);
    setNotice('');

    try {
      const payload = {
        ...bookForm,
        total_copies: Number(bookForm.total_copies)
      };

      if (editing) {
        await api(`/books/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        await api('/books', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }

      setModal('');
      setEditing(null);
      setBookForm(emptyBook);

      await refreshAdmin();

      setNotice('Book saved successfully.');
    } catch (error) {
      setNotice(error.message || 'Unable to save book.');
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------
  // ADMIN: DELETE BOOK
  // ---------------------------------------------

  async function deleteBook(id) {
    if (!window.confirm('Delete this book?')) return;

    try {
      await api(`/books/${id}`, {
        method: 'DELETE'
      });

      await refreshAdmin();

      setNotice('Book deleted successfully.');
    } catch (error) {
      setNotice(error.message || 'Unable to delete book.');
    }
  }

  // ---------------------------------------------
  // ADMIN: ISSUE BOOK
  // ---------------------------------------------

  async function issueBook(e) {
    e.preventDefault();

    setBusy(true);
    setNotice('');

    try {
      await api('/records/issue', {
        method: 'POST',

        body: JSON.stringify({
          ...issueForm,
          due_at: new Date(issueForm.due_at).toISOString()
        })
      });

      setModal('');

      setIssueForm({
        student_id: '',
        book_id: '',
        due_at: dateInput()
      });

      await refreshAdmin();

      setNotice('Book issued successfully.');
    } catch (error) {
      setNotice(error.message || 'Unable to issue book.');
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------
  // ADMIN: RETURN BOOK
  // ---------------------------------------------

  async function returnBook(id) {
    try {
      await api(`/records/${id}/return`, {
        method: 'POST'
      });

      await refreshAdmin();

      setNotice('Book returned successfully.');
    } catch (error) {
      setNotice(error.message || 'Unable to return book.');
    }
  }

  // ---------------------------------------------
  // OPEN BOOK FORM
  // ---------------------------------------------

  function openBook(book = null) {
    setEditing(book);

    setBookForm(
      book
        ? {
            title: book.title,
            author: book.author,
            isbn: book.isbn || '',
            category: book.category,
            total_copies: book.total_copies,
            shelf_location: book.shelf_location || '',
            cover_url: book.cover_url || ''
          }
        : { ...emptyBook }
    );

    setModal('book');
  }

  // ---------------------------------------------
  // SEARCH BOOKS
  // ---------------------------------------------

  const filteredBooks = useMemo(() => {
    return data.books.filter(book =>
      `${book.title} ${book.author} ${book.category}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  }, [data.books, search]);

  const studentRecords = data.records;

  // ---------------------------------------------
  // INITIAL LOADING
  // ---------------------------------------------

  if (authChecking) {
    return (
      <LoadingScreen message="Checking your library session..." />
    );
  }

  // ---------------------------------------------
  // LOGIN SCREEN
  // ---------------------------------------------

  if (!session) {
    return (
      <AuthScreen
        mode={authMode}
        setMode={setAuthMode}
        accountType={accountType}
        setAccountType={setAccountType}
        form={authForm}
        setForm={setAuthForm}
        submit={submitAuth}
        busy={authBusy}
        notice={notice}
      />
    );
  }

  // ---------------------------------------------
  // ROLE VERIFICATION LOADING
  // ---------------------------------------------

  if (!profile) {
    return (
      <LoadingScreen message="Verifying your library account..." />
    );
  }

  // ---------------------------------------------
  // NAVIGATION
  // ---------------------------------------------

  const adminNav = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard
    },
    {
      id: 'books',
      label: 'Book collection',
      icon: Library
    },
    {
      id: 'students',
      label: 'Students',
      icon: Users
    },
    {
      id: 'records',
      label: 'Issue & returns',
      icon: ArrowLeftRight
    },
    {
      id: 'history',
      label: 'Library history',
      icon: ClipboardList
    }
  ];

  const studentNav = [
    {
      id: 'dashboard',
      label: 'My dashboard',
      icon: LayoutDashboard
    },
    {
      id: 'books',
      label: 'Browse books',
      icon: Library
    },
    {
      id: 'my-records',
      label: 'My borrowing history',
      icon: BookCheck
    }
  ];

  const nav = isAdmin ? adminNav : studentNav;

  // ---------------------------------------------
  // MAIN APPLICATION UI
  // ---------------------------------------------

  return (
    <div className="app-shell">

      {/* SIDEBAR */}

      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>

        <div className="brand">
          <div className="brand-mark">
            <Leaf size={21} />
          </div>

          <div>
            <b>Leaf & Ledger</b>
            <small>LIBRARY SPACE</small>
          </div>
        </div>

        <div className="nav-caption">
          {isAdmin
            ? 'ADMIN WORKSPACE'
            : 'STUDENT WORKSPACE'}
        </div>

        <nav>
          {nav.map(item => (
            <button
              key={item.id}
              className={`nav-item ${
                page === item.id ? 'active' : ''
              }`}
              onClick={() => {
                setPage(item.id);
                setMobileNav(false);
              }}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">

          <div className="mini-note">
            <BookMarked size={18} />
            <span>Every book opens a new world.</span>
          </div>

          <button
            className="nav-item logout"
            onClick={signOut}
          >
            <LogOut size={18} />
            Sign out
          </button>

        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main-area">

        {/* TOP BAR */}

        <header className="topbar">

          <button
            className="mobile-menu icon-btn"
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu />
          </button>

          <div>
            <span className="eyebrow">
              {isAdmin
                ? 'LIBRARY ADMINISTRATION'
                : 'STUDENT LIBRARY'}
            </span>

            <h1>
              {nav.find(n => n.id === page)?.label || 'Library'}
            </h1>
          </div>

          <div className="profile-chip">

            <div className="avatar">
              {(profile.full_name || profile.email || 'U')
                .charAt(0)
                .toUpperCase()}
            </div>

            <div>
              <b>{profile.full_name || profile.email}</b>

              <small>
                {isAdmin ? (
                  <>
                    <ShieldCheck size={12} />
                    Administrator
                  </>
                ) : (
                  <>
                    <GraduationCap size={12} />
                    Student
                  </>
                )}
              </small>
            </div>

          </div>
        </header>

        {/* NOTIFICATIONS */}

        {notice && (
          <div className="notice">
            <span>{notice}</span>

            <button onClick={() => setNotice('')}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* ADMIN DASHBOARD */}

        {isAdmin && page === 'dashboard' && (
          <Dashboard
            data={data}
            setPage={setPage}
          />
        )}

        {/* STUDENT DASHBOARD */}

        {isStudent && page === 'dashboard' && (
          <StudentDashboard
            profile={profile}
            books={data.books}
            records={studentRecords}
            setPage={setPage}
          />
        )}

        {/* BOOK COLLECTION */}

        {page === 'books' && (
          <section className="content-section">

            <div className="section-heading">

              <div>
                <h2>
                  {isAdmin
                    ? 'Manage book collection'
                    : 'Explore our library'}
                </h2>

                <p>
                  {isAdmin
                    ? 'Add, edit, delete and search library books.'
                    : 'Discover books available in the library.'}
                </p>
              </div>

              {isAdmin && (
                <button
                  className="primary-btn"
                  onClick={() => openBook()}
                >
                  <Plus size={17} />
                  Add book
                </button>
              )}

            </div>

            {/* SEARCH */}

            <div className="search-box">
              <Search size={18} />

              <input
                placeholder="Search by title, author or category..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            {/* BOOK CARDS */}

            <div className="book-grid">

              {filteredBooks.map(book => (
                <article
                  className="book-card"
                  key={book.id}
                >

                  <div
                    className="book-cover"
                    style={{
                      background: coverColor(book.category)
                    }}
                  >
                    {book.cover_url ? (
                      <img
                        src={book.cover_url}
                        alt={book.title}
                      />
                    ) : (
                      <>
                        <BookOpen size={34} />
                        <span>{book.category}</span>
                      </>
                    )}
                  </div>

                  <div className="book-info">

                    <span className="category-tag">
                      {book.category}
                    </span>

                    <h3>{book.title}</h3>

                    <p>by {book.author}</p>

                    <div className="book-bottom">

                      <span
                        className={
                          book.available_copies > 0
                            ? 'available'
                            : 'unavailable'
                        }
                      >
                        {book.available_copies ?? 0} available
                      </span>

                      {isAdmin && (
                        <div className="inline-actions">

                          <button
                            className="icon-btn"
                            onClick={() => openBook(book)}
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            className="icon-btn danger"
                            onClick={() => deleteBook(book.id)}
                          >
                            <Trash2 size={15} />
                          </button>

                        </div>
                      )}

                    </div>
                  </div>
                </article>
              ))}

            </div>

            {!filteredBooks.length && (
              <Empty
                title="No books found"
                detail="Try another search."
              />
            )}

          </section>
        )}

        {/* ADMIN STUDENT DIRECTORY */}

        {isAdmin && page === 'students' && (
          <section className="content-section">

            <div className="section-heading">

              <div>
                <h2>Student directory</h2>
                <p>View registered library members.</p>
              </div>

              <span className="count-pill">
                {data.students.length} students
              </span>

            </div>

            <div className="table-wrap">

              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Account ID</th>
                    <th>Joined</th>
                  </tr>
                </thead>

                <tbody>
                  {data.students.map(student => (
                    <tr key={student.id}>

                      <td>
                        <b>
                          {student.full_name || 'Student'}
                        </b>
                      </td>

                      <td className="muted-cell">
                        {student.id.slice(0, 8)}…
                      </td>

                      <td>
                        {new Date(
                          student.created_at
                        ).toLocaleDateString()}
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>

              {!data.students.length && (
                <Empty
                  title="No students yet"
                  detail="Registered students will appear here."
                />
              )}

            </div>
          </section>
        )}

        {/* ADMIN ISSUE AND HISTORY */}

        {isAdmin &&
          (page === 'records' || page === 'history') && (
            <Records
              records={data.records}
              onReturn={returnBook}
              onIssue={() => setModal('issue')}
              page={page}
            />
          )}

        {/* STUDENT PERSONAL HISTORY */}

        {isStudent && page === 'my-records' && (
          <StudentRecords records={studentRecords} />
        )}

      </main>

      {/* ADD / EDIT BOOK MODAL */}

      {isAdmin && modal === 'book' && (
        <Modal
          title={editing ? 'Edit book' : 'Add a new book'}
          close={() => setModal('')}
        >

          <form
            className="form-grid"
            onSubmit={saveBook}
          >

            <Field label="Book title" required>
              <input
                required
                value={bookForm.title}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    title: e.target.value
                  })
                }
              />
            </Field>

            <Field label="Author" required>
              <input
                required
                value={bookForm.author}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    author: e.target.value
                  })
                }
              />
            </Field>

            <Field label="ISBN">
              <input
                value={bookForm.isbn}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    isbn: e.target.value
                  })
                }
              />
            </Field>

            <Field label="Category">
              <input
                value={bookForm.category}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    category: e.target.value
                  })
                }
              />
            </Field>

            <Field label="Total copies">
              <input
                type="number"
                min="0"
                required
                value={bookForm.total_copies}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    total_copies: e.target.value
                  })
                }
              />
            </Field>

            <Field label="Shelf location">
              <input
                value={bookForm.shelf_location}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    shelf_location: e.target.value
                  })
                }
              />
            </Field>

            <Field label="Cover image URL" wide>
              <input
                type="url"
                value={bookForm.cover_url}
                onChange={e =>
                  setBookForm({
                    ...bookForm,
                    cover_url: e.target.value
                  })
                }
              />
            </Field>

            <div className="modal-actions">

              <button
                type="button"
                className="secondary-btn"
                onClick={() => setModal('')}
              >
                Cancel
              </button>

              <button
                className="primary-btn"
                disabled={busy}
              >
                {busy ? 'Saving...' : 'Save book'}
              </button>

            </div>
          </form>

        </Modal>
      )}

      {/* ISSUE BOOK MODAL */}

      {isAdmin && modal === 'issue' && (
        <Modal
          title="Issue a book"
          close={() => setModal('')}
        >

          <form
            className="form-grid"
            onSubmit={issueBook}
          >

            <Field label="Student">
              <select
                required
                value={issueForm.student_id}
                onChange={e =>
                  setIssueForm({
                    ...issueForm,
                    student_id: e.target.value
                  })
                }
              >
                <option value="">Select student</option>

                {data.students.map(student => (
                  <option
                    key={student.id}
                    value={student.id}
                  >
                    {student.full_name ||
                      student.id.slice(0, 8)}
                  </option>
                ))}

              </select>
            </Field>

            <Field label="Book">
              <select
                required
                value={issueForm.book_id}
                onChange={e =>
                  setIssueForm({
                    ...issueForm,
                    book_id: e.target.value
                  })
                }
              >
                <option value="">
                  Select available book
                </option>

                {data.books
                  .filter(book => book.available_copies > 0)
                  .map(book => (
                    <option
                      key={book.id}
                      value={book.id}
                    >
                      {book.title} ({book.available_copies} available)
                    </option>
                  ))}

              </select>
            </Field>

            <Field label="Return deadline" wide>
              <input
                type="datetime-local"
                required
                min={dateInput()}
                value={issueForm.due_at}
                onChange={e =>
                  setIssueForm({
                    ...issueForm,
                    due_at: e.target.value
                  })
                }
              />
            </Field>

            <div className="modal-actions">

              <button
                type="button"
                className="secondary-btn"
                onClick={() => setModal('')}
              >
                Cancel
              </button>

              <button
                className="primary-btn"
                disabled={busy}
              >
                {busy ? 'Processing...' : 'Confirm issue'}
              </button>

            </div>

          </form>
        </Modal>
      )}

    </div>
  );
}

// ---------------------------------------------
// LOGIN AND REGISTRATION SCREEN
// ---------------------------------------------

function AuthScreen({
  mode,
  setMode,
  accountType,
  setAccountType,
  form,
  setForm,
  submit,
  busy,
  notice
}) {
  const isSignup = mode === 'signup';

  return (
    <div className="auth-page">

      <div className="auth-decoration">

        <div className="auth-leaf">
          <Leaf size={34} />
        </div>

        <span className="eyebrow">
          WELCOME TO YOUR LIBRARY
        </span>

        <h1>
          Discover a<br />
          world of<br />
          knowledge.
        </h1>

        <p>
          Explore books, keep track of your borrowing history
          and enjoy your reading journey.
        </p>

        <div className="auth-quote">
          <BookOpen size={20} />
          <span>
            “A library is a place where stories come alive.”
          </span>
        </div>

      </div>

      <div className="auth-panel">

        <div className="auth-form-wrap">

          <div className="brand auth-brand">

            <div className="brand-mark">
              <Leaf size={21} />
            </div>

            <div>
              <b>Leaf & Ledger</b>
              <small>LIBRARY SPACE</small>
            </div>

          </div>

          <span className="eyebrow">
            LIBRARY ACCOUNT
          </span>

          <h2>
            {isSignup
              ? 'Create student account'
              : 'Welcome back'}
          </h2>

          <p className="form-intro">
            {isSignup
              ? 'Register with your details to access the library.'
              : 'Sign in to continue to your library workspace.'}
          </p>

          {/* ACCOUNT TYPE */}

          <div className="auth-tabs">

            <button
              type="button"
              className={
                accountType === 'student' ? 'active' : ''
              }
              onClick={() => {
                setAccountType('student');
                setMode('login');
              }}
            >
              <GraduationCap size={16} />
              Student
            </button>

            <button
              type="button"
              className={
                accountType === 'admin' ? 'active' : ''
              }
              onClick={() => {
                setAccountType('admin');
                setMode('login');
              }}
            >
              <ShieldCheck size={16} />
              Admin
            </button>

          </div>

          {notice && (
            <div className="notice auth-notice">
              {notice}
            </div>
          )}

          {/* AUTHENTICATION FORM */}

          <form onSubmit={submit}>

            {isSignup && (
              <Field label="Full name" required>
                <input
                  required
                  value={form.full_name}
                  onChange={e =>
                    setForm({
                      ...form,
                      full_name: e.target.value
                    })
                  }
                  placeholder="Enter your full name"
                />
              </Field>
            )}

            <Field label="Email address" required>
              <input
                type="email"
                required
                value={form.email}
                onChange={e =>
                  setForm({
                    ...form,
                    email: e.target.value
                  })
                }
                placeholder="Enter your email"
              />
            </Field>

            <Field label="Password" required>
              <input
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={e =>
                  setForm({
                    ...form,
                    password: e.target.value
                  })
                }
                placeholder="Enter your password"
              />
            </Field>

            <button
              className="primary-btn auth-submit"
              disabled={busy}
            >
              {busy
                ? 'Please wait...'
                : isSignup
                  ? 'Create student account'
                  : accountType === 'admin'
                    ? 'Sign in as Admin'
                    : 'Sign in as Student'}
            </button>

          </form>

          {/* STUDENT REGISTRATION OPTION */}

          {accountType === 'student' && (
            <p className="student-note">

              {isSignup
                ? 'Already have an account?'
                : "Don't have a student account?"}

              {' '}

              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setMode(isSignup ? 'login' : 'signup');
                }}
              >
                {isSignup ? 'Log in' : 'Register here'}
              </button>

            </p>
          )}

          {/* ADMIN INFORMATION */}

          {accountType === 'admin' && (
            <p className="student-note">
              <ShieldCheck size={15} />
              Restricted access for authorized administrators.
            </p>
          )}

        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------
// ADMIN DASHBOARD
// ---------------------------------------------

function Dashboard({ data, setPage }) {
  const stats = [
    {
      label: 'Books in collection',
      value: data.stats.totalBooks ?? data.books.length,
      icon: Library
    },
    {
      label: 'Registered students',
      value: data.stats.totalStudents ?? data.students.length,
      icon: Users
    },
    {
      label: 'Currently issued',
      value: data.stats.issuedBooks ?? 0,
      icon: ArrowLeftRight
    },
    {
      label: 'Overdue books',
      value: data.stats.overdueBooks ?? 0,
      icon: ClipboardList
    }
  ];

  return (
    <section className="content-section">

      <div className="welcome-banner">

        <div>
          <span className="eyebrow">
            LIBRARY ADMINISTRATION
          </span>

          <h2>Your library at a glance</h2>

          <p>
            Manage your collection, members and book circulation.
          </p>

          <button
            className="banner-btn"
            onClick={() => setPage('books')}
          >
            Manage books <span>→</span>
          </button>
        </div>

        <div className="banner-art">
          <BookOpen size={86} />
          <Leaf size={34} />
        </div>

      </div>

      {/* STATISTICS */}

      <div className="stats-grid">

        {stats.map(stat => (
          <div className="stat-card" key={stat.label}>

            <div className="stat-icon">
              <stat.icon size={20} />
            </div>

            <span>{stat.label}</span>

            <strong>{stat.value}</strong>

          </div>
        ))}

      </div>

      {/* RECENT BOOKS */}

      <div className="section-heading recent-heading">

        <div>
          <h2>Recently added books</h2>
          <p>Latest titles in your collection.</p>
        </div>

        <button
          className="text-btn"
          onClick={() => setPage('books')}
        >
          View all →
        </button>

      </div>

      <div className="recent-list">

        {data.books.slice(0, 4).map(book => (
          <div className="recent-book" key={book.id}>

            <div
              className="recent-cover"
              style={{
                background: coverColor(book.category)
              }}
            >
              <BookOpen size={21} />
            </div>

            <div className="recent-title">
              <b>{book.title}</b>
              <span>{book.author}</span>
            </div>

            <span className="category-tag">
              {book.category}
            </span>

            <span
              className={
                book.available_copies
                  ? 'available'
                  : 'unavailable'
              }
            >
              {book.available_copies} available
            </span>

          </div>
        ))}

        {!data.books.length && (
          <Empty
            title="Your collection is ready"
            detail="Add your first library book."
          />
        )}

      </div>

    </section>
  );
}

// ---------------------------------------------
// STUDENT DASHBOARD
// ---------------------------------------------

function StudentDashboard({
  profile,
  books,
  records,
  setPage
}) {
  const issued = records.filter(
    record => record.status === 'issued'
  );

  const overdue = issued.filter(
    record => new Date(record.due_at) < new Date()
  );

  return (
    <section className="content-section">

      <div className="welcome-banner">

        <div>
          <span className="eyebrow">
            STUDENT LIBRARY
          </span>

          <h2>
            Welcome, {profile.full_name || 'Student'}!
          </h2>

          <p>
            Find your next favourite book and keep track of your reading.
          </p>

          <button
            className="banner-btn"
            onClick={() => setPage('books')}
          >
            Explore books <span>→</span>
          </button>
        </div>

        <div className="banner-art">
          <BookOpen size={86} />
          <Leaf size={34} />
        </div>

      </div>

      {/* STUDENT STATISTICS */}

      <div className="stats-grid">

        <div className="stat-card">
          <div className="stat-icon">
            <Library size={20} />
          </div>

          <span>Books in library</span>

          <strong>{books.length}</strong>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <BookCheck size={20} />
          </div>

          <span>Currently borrowed</span>

          <strong>{issued.length}</strong>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <Clock size={20} />
          </div>

          <span>Overdue books</span>

          <strong>{overdue.length}</strong>
        </div>

      </div>

      {/* CURRENTLY BORROWED BOOKS */}

      <div className="section-heading recent-heading">

        <div>
          <h2>My currently borrowed books</h2>
          <p>Keep an eye on your return dates.</p>
        </div>

        <button
          className="text-btn"
          onClick={() => setPage('my-records')}
        >
          View history →
        </button>

      </div>

      <StudentRecords records={issued.slice(0, 4)} />

    </section>
  );
}

// ---------------------------------------------
// STUDENT BORROWING HISTORY
// ---------------------------------------------

function StudentRecords({ records }) {
  return (
    <section className="content-section">

      <div className="table-wrap">

        <table>
          <thead>
            <tr>
              <th>Book</th>
              <th>Issued date</th>
              <th>Due date</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>

            {records.map(record => {
              const isOverdue =
                record.status === 'issued' &&
                new Date(record.due_at) < new Date();

              return (
                <tr key={record.id}>

                  <td>
                    <b>
                      {record.books?.title || 'Book'}
                    </b>

                    <small className="table-sub">
                      {record.books?.author || ''}
                    </small>
                  </td>

                  <td>
                    {new Date(
                      record.issued_at
                    ).toLocaleDateString()}
                  </td>

                  <td>
                    {new Date(
                      record.due_at
                    ).toLocaleDateString()}
                  </td>

                  <td>
                    <span
                      className={`status ${
                        record.status === 'returned'
                          ? 'returned'
                          : isOverdue
                            ? 'overdue'
                            : 'issued'
                      }`}
                    >
                      {record.status === 'returned'
                        ? 'Returned'
                        : isOverdue
                          ? 'Overdue'
                          : 'Issued'}
                    </span>
                  </td>

                </tr>
              );
            })}

          </tbody>
        </table>

        {!records.length && (
          <Empty
            title="No borrowing records"
            detail="Your borrowed books will appear here."
          />
        )}

      </div>

    </section>
  );
}

// ---------------------------------------------
// ADMIN ISSUE AND RETURN RECORDS
// ---------------------------------------------

function Records({
  records,
  onReturn,
  onIssue,
  page
}) {
  const list =
    page === 'history'
      ? records
      : records.filter(
          record => record.status === 'issued'
        );

  return (
    <section className="content-section">

      <div className="section-heading">

        <div>
          <h2>
            {page === 'history'
              ? 'Borrowing history'
              : 'Current circulation'}
          </h2>

          <p>
            Monitor active loans and completed returns.
          </p>
        </div>

        {page === 'records' && (
          <button
            className="primary-btn"
            onClick={onIssue}
          >
            <Plus size={17} />
            Issue book
          </button>
        )}

      </div>

      <div className="table-wrap">

        <table>

          <thead>
            <tr>
              <th>Book</th>
              <th>Student</th>
              <th>Issued</th>
              <th>Due date</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>

            {list.map(record => {
              const isOverdue =
                record.status === 'issued' &&
                new Date(record.due_at) < new Date();

              return (
                <tr key={record.id}>

                  <td>
                    <b>
                      {record.books?.title || 'Book'}
                    </b>

                    <small className="table-sub">
                      {record.books?.author || ''}
                    </small>
                  </td>

                  <td>
                    {record.profiles?.full_name || 'Student'}
                  </td>

                  <td>
                    {new Date(
                      record.issued_at
                    ).toLocaleDateString()}
                  </td>

                  <td>
                    {new Date(
                      record.due_at
                    ).toLocaleDateString()}
                  </td>

                  <td>
                    <span
                      className={`status ${
                        record.status === 'returned'
                          ? 'returned'
                          : isOverdue
                            ? 'overdue'
                            : 'issued'
                      }`}
                    >
                      {record.status === 'returned'
                        ? 'Returned'
                        : isOverdue
                          ? 'Overdue'
                          : 'Issued'}
                    </span>
                  </td>

                  <td>
                    {record.status === 'issued' && (
                      <button
                        className="small-action"
                        onClick={() => onReturn(record.id)}
                      >
                        <RotateCcw size={14} />
                        Return
                      </button>
                    )}
                  </td>

                </tr>
              );
            })}

          </tbody>
        </table>

        {!list.length && (
          <Empty
            title="No borrowing records"
            detail="Book issues and returns will appear here."
          />
        )}

      </div>

    </section>
  );
}

// ---------------------------------------------
// LOADING SCREEN
// ---------------------------------------------

function LoadingScreen({ message }) {
  return (
    <div className="loading-screen">

      <div className="brand-mark">
        <Leaf />
      </div>

      <h2>{message}</h2>

      <p>Please wait...</p>

    </div>
  );
}

// ---------------------------------------------
// REUSABLE FORM FIELD
// ---------------------------------------------

function Field({
  label,
  children,
  wide,
  required
}) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>

      <span>
        {label}
        {required ? ' *' : ''}
      </span>

      {children}

    </label>
  );
}

// ---------------------------------------------
// REUSABLE MODAL
// ---------------------------------------------

function Modal({
  title,
  children,
  close
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={e =>
        e.target === e.currentTarget && close()
      }
    >

      <div className="modal">

        <div className="modal-header">

          <h2>{title}</h2>

          <button
            className="icon-btn"
            onClick={close}
          >
            <X />
          </button>

        </div>

        {children}

      </div>

    </div>
  );
}

// ---------------------------------------------
// EMPTY STATE
// ---------------------------------------------

function Empty({
  title,
  detail
}) {
  return (
    <div className="empty-state">

      <div>
        <BookOpen size={25} />
      </div>

      <b>{title}</b>

      <p>{detail}</p>

    </div>
  );
}

// ---------------------------------------------
// BOOK COVER COLORS
// ---------------------------------------------

function coverColor(category = '') {
  const colors = [
    '#e8eee2',
    '#f0e7d9',
    '#e7e9df',
    '#eee5e1',
    '#e6ece9'
  ];

  let n = 0;

  for (const character of category) {
    n += character.charCodeAt(0);
  }

  return colors[n % colors.length];
}

// ---------------------------------------------
// EXPORT
// ---------------------------------------------

export default App;
