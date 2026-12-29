import { signOut } from 'firebase/auth';
import { auth, db } from './firebase';
import React, { useState, useEffect, useMemo } from 'react';
import { useRef } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import {
  Wallet,
  PlusCircle,
  PieChart,
  BarChart3,
  Settings,
  AlertCircle,
  Sparkles,
  Trash2,
  Edit3,
  Check,
  X,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Building2,
  Banknote,
  ShieldCheck,
  UserCheck,
  Eye,
  Plus,
  Download,
} from 'lucide-react';

// --- Initial Data & Constants ---

const MONTHS_MG = [
  'Janoary', 'Febroary', 'Martsa', 'Aprily', 'Mey', 'Jona',
  'Jolay', 'Aogositra', 'Septambra', 'Oktobra', 'Novambra', 'Desambra'
];

const WALLETS = [
  { id: 'tanana', label: 'Tanana (Espèces)', icon: Banknote, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
  { id: 'momo', label: 'Mobile Money', icon: Smartphone, color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { id: 'banky', label: 'Banky', icon: Building2, color: 'text-blue-600 bg-blue-50 border-blue-200' },
];

const DEFAULT_CATEGORIES = [
  {
    id: 'cat_sakafo',
    name: 'Sakafo',
    subcategories: ['Bazary', 'Vary & Menaka', 'Hors foyer'],
  },
  {
    id: 'cat_trano',
    name: 'Trano & Jiro/Rano',
    subcategories: ['Hofantrano', 'Jirama', 'Internet & Telefaonina'],
  },
  {
    id: 'cat_fitaterana',
    name: 'Fitaterana',
    subcategories: ['Solika', 'Taxibe / Taxi', 'Fikojakojana'],
  },
  {
    id: 'cat_fahasalamana',
    name: 'Fahasalamana',
    subcategories: ['Fanafody', 'Dokotera'],
  },
  {
    id: 'cat_fianakaviana',
    name: 'Fianakaviana',
    subcategories: ['Zaza / Fianarana', 'Fitafiana', 'Fanampiana'],
  },
  {
    id: 'cat_fialamboly',
    name: 'Fialam-boly',
    subcategories: ['Fivoahana', 'Fanomezana', 'Hafa'],
  },
];

const YEARS_RANGE = [2027, 2028, 2029, 2030, 2031];

const STORAGE_KEY = 'tetibola_mga_v1_data';

// --- Helper Functions ---

const formatAr = (amount) => {
  const num = Number(amount) || 0;
  return `${Math.round(num).toLocaleString('fr-FR')} Ar`;
};

const getMonthKey = (year, monthIndex) => {
  const m = String(monthIndex + 1).padStart(2, '0');
  return `${year}-${m}`;
};

const getPrevMonthKey = (year, monthIndex) => {
  if (monthIndex === 0) return getMonthKey(year - 1, 11);
  return getMonthKey(year, monthIndex - 1);
};

const formatMonthLabel = (monthKey) => {
  if (!monthKey) return '';
  const [y, m] = monthKey.split('-');
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${MONTHS_MG[idx]} ${y}`;
};

const getTodayISO = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// --- Main Application Component ---

export default function App() {
  // Active tab: 'fandaniana' | 'tatitra' | 'tetibola' | '5taona' | 'fikirana'
  const [activeTab, setActiveTab] = useState('tetibola');
  // Sub-mode inside Fandaniana tab: 'fandaniana' | 'famindrana'
  const [fandanianaMode, setFandanianaMode] = useState('fandaniana');

  // Selected month/year (defaults to Jan 2027 as requested)
  const [selectedYear, setSelectedYear] = useState(2027);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(0); // 0 = Janoary

  // App state persisted to localStorage
  const [role, setRole] = useState('mpanoratra'); // 'mpanoratra' | 'mpanaraka'
  const [spouseEmail, setSpouseEmail] = useState('');
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [budgets, setBudgets] = useState({}); // { '2027-01': { salary, otherIncome, allocations: { catId: { subName: amount } }, comments: [] } }
  const [expenses, setExpenses] = useState([]); // [{ id, date, monthKey, amount, note, wallet, catId, subName, comments: [] }]
  const [transfers, setTransfers] = useState([]); // [{ id, date, monthKey, amount, fromWallet, toWallet, note }]

  // Toast message (no alert/confirm)
  const [toast, setToast] = useState(null);

  // Expense form state
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expWallet, setExpWallet] = useState('tanana');
  const [expCatId, setExpCatId] = useState(DEFAULT_CATEGORIES[0].id);
  const [expSubName, setExpSubName] = useState(DEFAULT_CATEGORIES[0].subcategories[0]);

  // Internal transfer (Virement interne) form state
  const [trAmount, setTrAmount] = useState('');
  const [trNote, setTrNote] = useState('');
  const [trFromWallet, setTrFromWallet] = useState('banky');
  const [trToWallet, setTrToWallet] = useState('tanana');

  // Comment modal/input state
  const [commentTargetId, setCommentTargetId] = useState(null);
  const [commentText, setCommentText] = useState('');

  // Category management state (in Fikirana)
  const [newCatName, setNewCatName] = useState('');
  const [newSubInputs, setNewSubInputs] = useState({});
  const [editingCatId, setEditingCatId] = useState(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingSub, setEditingSub] = useState(null); // { catId, oldName, newName }

     const isRemoteUpdate = useRef(false);
  const hasLoadedInitial = useRef(false);

  // 1. Écoute en temps réel Firestore (sans écraser le rôle local de l'appareil)
  useEffect(() => {
    try {
      const savedLocal = localStorage.getItem(STORAGE_KEY);
      if (savedLocal) {
        const parsedLocal = JSON.parse(savedLocal);
        if (parsedLocal.role) setRole(parsedLocal.role);
      }
    } catch (e) {}

    const budgetDocRef = doc(db, 'foyer', 'budget_principal');

    const unsubscribe = onSnapshot(budgetDocRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        isRemoteUpdate.current = true;

        if (data.spouseEmail !== undefined) setSpouseEmail(data.spouseEmail);
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
          setExpCatId((prev) => prev || data.categories[0].id);
          setExpSubName((prev) => prev || data.categories[0].subcategories[0] || '');
        }
        if (data.budgets && typeof data.budgets === 'object') setBudgets(data.budgets);
        if (Array.isArray(data.expenses)) setExpenses(data.expenses);
        if (Array.isArray(data.transfers)) setTransfers(data.transfers);

        const currentLocalRole = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}').role;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, role: currentLocalRole || role }));
        hasLoadedInitial.current = true;
      } else {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.role) setRole(parsed.role);
            if (parsed.spouseEmail) setSpouseEmail(parsed.spouseEmail);
            if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
              setCategories(parsed.categories);
            }
            if (parsed.budgets) setBudgets(parsed.budgets);
            if (Array.isArray(parsed.expenses)) setExpenses(parsed.expenses);
            if (Array.isArray(parsed.transfers)) setTransfers(parsed.transfers);
            const { role: _ignoredRole, ...syncData } = parsed;
            setDoc(budgetDocRef, syncData, { merge: true });
          }
        } catch (e) {
          console.error('Erreur migration locale:', e);
        }
        hasLoadedInitial.current = true;
      }
    });

    return () => unsubscribe();
  }, []);

  // 2. Sauvegarde automatique vers Firestore (données partagées) + localStorage (rôle local)
  useEffect(() => {
    if (!hasLoadedInitial.current) return;

    const sharedPayload = {
      spouseEmail,
      categories,
      budgets,
      expenses,
      transfers,
      updatedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...sharedPayload, role }));

      if (isRemoteUpdate.current) {
        isRemoteUpdate.current = false;
        return;
      }

      const budgetDocRef = doc(db, 'foyer', 'budget_principal');
      setDoc(budgetDocRef, sharedPayload, { merge: true }).catch((err) => {
        console.error('Erreur synchronisation Firestore:', err);
      });
    } catch (e) {
      console.error('Erreur sauvegarde:', e);
    }
  }, [role, spouseEmail, categories, budgets, expenses, transfers]);

    }
  }, [role, spouseEmail, categories, budgets, expenses, transfers]);

  const isEditor = role === 'mpanoratra';
  const monthKey = getMonthKey(selectedYear, selectedMonthIdx);
  const prevMonthKey = getPrevMonthKey(selectedYear, selectedMonthIdx);

  // Current month budget object
  const currentBudget = useMemo(() => {
    return (
      budgets[monthKey] || {
        salary: 0,
        otherIncome: 0,
        allocations: {},
        walletAllocations: { tanana: 0, momo: 0, banky: 0 },
        comments: [],
      }
    );
  }, [budgets, monthKey]);

  // Wallet allocations (where the monthly income is stored: Tanana, Mobile Money, Banky)
  const walletAllocations = useMemo(
    () => ({
      tanana: Number(currentBudget.walletAllocations?.tanana) || 0,
      momo: Number(currentBudget.walletAllocations?.momo) || 0,
      banky: Number(currentBudget.walletAllocations?.banky) || 0,
    }),
    [currentBudget.walletAllocations]
  );

  // 17% minimum savings calculated ONLY on salary
  const minSavings17 = Math.round((Number(currentBudget.salary) || 0) * 0.17);
  const totalIncome = (Number(currentBudget.salary) || 0) + (Number(currentBudget.otherIncome) || 0);
  const availableToAllocate = Math.max(0, totalIncome - minSavings17);

  const totalWalletAllocated =
    walletAllocations.tanana + walletAllocations.momo + walletAllocations.banky;
  const walletRemainingToAssign = totalIncome - totalWalletAllocated;

  // Real-time sum of all allocations in the current month budget
  const totalAllocated = useMemo(() => {
    const allocs = currentBudget.allocations || {};
    let sum = 0;
    Object.values(allocs).forEach((subObj) => {
      if (subObj && typeof subObj === 'object') {
        Object.values(subObj).forEach((val) => {
          sum += Number(val) || 0;
        });
      }
    });
    return sum;
  }, [currentBudget.allocations]);

  // Remaining amount to allocate (Reste auto)
  const remainingToAllocate = availableToAllocate - totalAllocated;
  const isBudgetDepleted = totalIncome > 0 && remainingToAllocate <= 0;

  // Expenses for the selected month
  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.monthKey === monthKey),
    [expenses, monthKey]
  );

  // Internal transfers for the selected month
  const monthTransfers = useMemo(
    () => transfers.filter((t) => t.monthKey === monthKey),
    [transfers, monthKey]
  );

  const totalMonthSpent = useMemo(
    () => monthExpenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0),
    [monthExpenses]
  );

  // Volatile cash balance per wallet for the current month (spent)
  const walletTotals = useMemo(() => {
    const spent = { tanana: 0, momo: 0, banky: 0 };
    monthExpenses.forEach((e) => {
      if (spent[e.wallet] !== undefined) {
        spent[e.wallet] += Number(e.amount) || 0;
      }
    });
    return spent;
  }, [monthExpenses]);

  // Net transfer adjustment per wallet for the current month (does NOT change total monthly cash)
  const walletTransferNet = useMemo(() => {
    const net = { tanana: 0, momo: 0, banky: 0 };
    monthTransfers.forEach((t) => {
      const amt = Number(t.amount) || 0;
      if (net[t.fromWallet] !== undefined) net[t.fromWallet] -= amt;
      if (net[t.toWallet] !== undefined) net[t.toWallet] += amt;
    });
    return net;
  }, [monthTransfers]);

  const cashRemaining = totalIncome - totalMonthSpent;

  // Spending grouped by category & subcategory for current month
  const spentByCatSub = useMemo(() => {
    const map = {};
    monthExpenses.forEach((e) => {
      if (!map[e.catId]) map[e.catId] = {};
      map[e.catId][e.subName] = (map[e.catId][e.subName] || 0) + (Number(e.amount) || 0);
    });
    return map;
  }, [monthExpenses]);

  // Spending grouped for previous month (for Auto-allocation)
  const prevMonthSpent = useMemo(() => {
    const map = {};
    expenses
      .filter((e) => e.monthKey === prevMonthKey)
      .forEach((e) => {
        if (!map[e.catId]) map[e.catId] = {};
        map[e.catId][e.subName] = (map[e.catId][e.subName] || 0) + (Number(e.amount) || 0);
      });
    return map;
  }, [expenses, prevMonthKey]);

  // Update budget helper
  const updateCurrentBudget = (updater) => {
    setBudgets((prev) => {
      const existing = prev[monthKey] || {
        salary: 0,
        otherIncome: 0,
        allocations: {},
        walletAllocations: { tanana: 0, momo: 0, banky: 0 },
        comments: [],
      };
      return {
        ...prev,
        [monthKey]: typeof updater === 'function' ? updater(existing) : updater,
      };
    });
  };

  // Update a single wallet's initial monthly allocation
  const handleWalletAllocationChange = (walletId, value) => {
    if (!isEditor) return;
    const num = Math.max(0, Number(value) || 0);
    updateCurrentBudget((b) => ({
      ...b,
      walletAllocations: {
        ...(b.walletAllocations || { tanana: 0, momo: 0, banky: 0 }),
        [walletId]: num,
      },
    }));
  };

  // Handle Month Navigation
  const changeMonth = (delta) => {
    let newMonth = selectedMonthIdx + delta;
    let newYear = selectedYear;
    if (newMonth < 0) {
      newMonth = 11;
      newYear = Math.max(2027, selectedYear - 1);
    } else if (newMonth > 11) {
      newMonth = 0;
      newYear = Math.min(2031, selectedYear + 1);
    }
    setSelectedYear(newYear);
    setSelectedMonthIdx(newMonth);
  };

  // Apply Auto-Allocation based on previous month actual spending
  const handleApplyAutoAllocation = () => {
    if (!isEditor) return;
    const hasPrev = Object.keys(prevMonthSpent).length > 0;
    if (!hasPrev) {
      showToast(`Tsy mbola misy fandaniana voasoratra tamin'ny ${formatMonthLabel(prevMonthKey)}`, 'error');
      return;
    }
    updateCurrentBudget((b) => ({
      ...b,
      allocations: JSON.parse(JSON.stringify(prevMonthSpent)),
    }));
    showToast(`Nampidirina ny soso-kevitra avy amin'ny ${formatMonthLabel(prevMonthKey)}`);
  };

  // Update a single subcategory allocation
  const handleAllocationChange = (catId, subName, value) => {
    if (!isEditor) return;
    const num = Math.max(0, Number(value) || 0);
    updateCurrentBudget((b) => {
      const allocs = { ...(b.allocations || {}) };
      allocs[catId] = { ...(allocs[catId] || {}), [subName]: num };
      return { ...b, allocations: allocs };
    });
  };

  // Add Expense
  const handleAddExpense = (e) => {
    e.preventDefault();
    const amountNum = Number(expAmount);
    if (!amountNum || amountNum <= 0) {
      showToast('Ampidiro ny vola lany mihoatra ny 0', 'error');
      return;
    }
    const newExp = {
      id: `exp_${Date.now()}`,
      date: getTodayISO(),
      monthKey,
      amount: amountNum,
      note: expNote.trim() || 'Tsy misy fanamarihana',
      wallet: expWallet,
      catId: expCatId,
      subName: expSubName,
      comments: [],
    };
    setExpenses((prev) => [newExp, ...prev]);
    setExpAmount('');
    setExpNote('');
    showToast('Voasoratra ny fandaniana!');
  };

  const handleDeleteExpense = (id) => {
    if (!isEditor) return;
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    showToast('Voafafa ny fandaniana');
  };

  // Add Internal Transfer (Virement interne)
  const handleAddTransfer = (e) => {
    e.preventDefault();
    const amountNum = Number(trAmount);
    if (!amountNum || amountNum <= 0) {
      showToast('Ampidiro ny vola afindra mihoatra ny 0', 'error');
      return;
    }
    if (trFromWallet === trToWallet) {
      showToast('Tsy maintsy kitapo roa samy hafa no fidina', 'error');
      return;
    }
    const newTransfer = {
      id: `tr_${Date.now()}`,
      date: getTodayISO(),
      monthKey,
      amount: amountNum,
      fromWallet: trFromWallet,
      toWallet: trToWallet,
      note: trNote.trim() || 'Famindrana vola',
    };
    setTransfers((prev) => [newTransfer, ...prev]);
    setTrAmount('');
    setTrNote('');
    showToast('Voarakitra ny famindrana vola!');
  };

  const handleDeleteTransfer = (id) => {
    if (!isEditor) return;
    setTransfers((prev) => prev.filter((t) => t.id !== id));
    showToast('Voafafa ny famindrana vola');
  };

  // Add Cloud Comment to an expense
  const handleAddComment = (expId) => {
    if (!commentText.trim()) return;
    setExpenses((prev) =>
      prev.map((item) => {
        if (item.id !== expId) return item;
        const comments = item.comments || [];
        return {
          ...item,
          comments: [
            ...comments,
            {
              id: `c_${Date.now()}`,
              author: role === 'mpanoratra' ? 'Mpanoratra' : 'Mpanaraka',
              text: commentText.trim(),
              date: getTodayISO(),
            },
          ],
        };
      })
    );
    setCommentText('');
    setCommentTargetId(null);
    showToast('Voapetraka ny hevitra (commentaire)');
  };

  // Category & Subcategory CRUD
  const handleAddCategory = () => {
    if (!isEditor || !newCatName.trim()) return;
    const id = `cat_${Date.now()}`;
    setCategories((prev) => [
      ...prev,
      { id, name: newCatName.trim(), subcategories: ['Ankapobeny'] },
    ]);
    setNewCatName('');
    showToast('Sokajy vaovao nampidirina!');
  };

  const handleRenameCategory = (catId) => {
    if (!isEditor || !editingCatName.trim()) return;
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, name: editingCatName.trim() } : c))
    );
    setEditingCatId(null);
    setEditingCatName('');
    showToast('Voanova ny anaran\'ny sokajy');
  };

  const handleDeleteCategory = (catId) => {
    if (!isEditor) return;
    if (categories.length <= 1) {
      showToast('Tsy maintsy misy sokajy iray farafahakeliny', 'error');
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== catId));
    if (expCatId === catId) {
      const remaining = categories.filter((c) => c.id !== catId);
      setExpCatId(remaining[0].id);
      setExpSubName(remaining[0].subcategories[0] || '');
    }
    showToast('Voafafa ny sokajy');
  };

  const handleAddSubcategory = (catId) => {
    if (!isEditor) return;
    const name = (newSubInputs[catId] || '').trim();
    if (!name) return;
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== catId) return c;
        if (c.subcategories.includes(name)) return c;
        return { ...c, subcategories: [...c.subcategories, name] };
      })
    );
    setNewSubInputs((prev) => ({ ...prev, [catId]: '' }));
    showToast('Zana-tsokajy nampidirina!');
  };

  const handleRenameSubcategory = (catId, oldName, newName) => {
    if (!isEditor || !newName.trim()) return;
    const trimmed = newName.trim();
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== catId) return c;
        return {
          ...c,
          subcategories: c.subcategories.map((s) => (s === oldName ? trimmed : s)),
        };
      })
    );
    setEditingSub(null);
    showToast('Voanova ny anaran\'ny zana-tsokajy');
  };

  const handleDeleteSubcategory = (catId, subName) => {
    if (!isEditor) return;
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== catId) return c;
        if (c.subcategories.length <= 1) return c;
        return { ...c, subcategories: c.subcategories.filter((s) => s !== subName) };
      })
    );
    showToast('Voafafa ny zana-tsokajy');
  };

  // Export CSV (Excel / Google Sheets compatible with UTF-8 BOM)
  const escapeCSV = (val) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const handleExportCSV = (scope = 'month') => {
    const targetExpenses = scope === 'month' ? monthExpenses : expenses;
    const targetTransfers = scope === 'month' ? monthTransfers : transfers;

    const headers = [
      'Daty',
      'Volana',
      'Karazana',
      'Sokajy',
      'Zana-tsokajy',
      'Kitapo',
      'Fanamarihana',
      'Vola (Ar)',
    ];

    const rows = [];

    targetExpenses.forEach((e) => {
      const cat = categories.find((c) => c.id === e.catId);
      const w = WALLETS.find((wl) => wl.id === e.wallet);
      rows.push([
        e.date,
        e.monthKey,
        'Fandaniana',
        cat?.name || 'Sokajy',
        e.subName || '',
        w?.label || e.wallet,
        e.note || '',
        Number(e.amount) || 0,
      ]);
    });

    targetTransfers.forEach((t) => {
      const fromW = WALLETS.find((wl) => wl.id === t.fromWallet);
      const toW = WALLETS.find((wl) => wl.id === t.toWallet);
      rows.push([
        t.date,
        t.monthKey,
        'Famindrana vola',
        'Virement interne',
        `${fromW?.label.split(' ')[0] || t.fromWallet} -> ${toW?.label.split(' ')[0] || t.toWallet}`,
        `${fromW?.label || t.fromWallet} / ${toW?.label || t.toWallet}`,
        t.note || '',
        Number(t.amount) || 0,
      ]);
    });

    if (rows.length === 0) {
      showToast('Tsy misy angon-drakitra azo sintonina', 'error');
      return;
    }

    rows.sort((a, b) => String(b[0]).localeCompare(String(a[0])));

    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(escapeCSV).join(';')).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      scope === 'month'
        ? `MJ_pilote_releve_${monthKey}.csv`
        : `MJ_pilote_releve_rehetra.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Voasintona ny rakitra CSV (Excel / Sheets)!');
  };

  // Active category object for expense form
  const activeExpCategory = useMemo(
    () => categories.find((c) => c.id === expCatId) || categories[0],
    [categories, expCatId]
  );

  // 5-Year Stats (2027 - 2031)
  const fiveYearStats = useMemo(() => {
    return YEARS_RANGE.map((year) => {
      let income = 0;
      let savingsTarget = 0;
      let spent = 0;

      for (let m = 0; m < 12; m++) {
        const key = getMonthKey(year, m);
        const b = budgets[key];
        if (b) {
          const sal = Number(b.salary) || 0;
          const oth = Number(b.otherIncome) || 0;
          income += sal + oth;
          savingsTarget += Math.round(sal * 0.17);
        }
      }

      expenses.forEach((e) => {
        if (e.monthKey && e.monthKey.startsWith(`${year}-`)) {
          spent += Number(e.amount) || 0;
        }
      });

      const actualSavings = Math.max(0, income - spent);
      return { year, income, spent, savingsTarget, actualSavings };
    });
  }, [budgets, expenses]);

  const maxChartValue = useMemo(() => {
    let max = 1;
    fiveYearStats.forEach((s) => {
      if (s.income > max) max = s.income;
      if (s.spent > max) max = s.spent;
      if (s.actualSavings > max) max = s.actualSavings;
    });
    return max;
  }, [fiveYearStats]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-36 font-sans">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 max-w-sm w-full">
          <div
            className={`rounded-2xl px-4 py-2.5 text-xs font-bold shadow-lg text-white text-center ${
              toast.type === 'error' ? 'bg-rose-600' : 'bg-teal-700'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}

      {/* Header with Month Switcher */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-black text-teal-700 leading-tight">M$J pilote</h1>
            <p className="text-[10px] font-semibold text-slate-500">
              {role === 'mpanoratra' ? 'Mpanoratra (Admin)' : 'Mpanaraka (Vady)'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
            <button
              onClick={() => changeMonth(-1)}
              className="p-1.5 rounded-lg hover:bg-white text-slate-700 transition"
              aria-label="Volana lasa"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-extrabold text-slate-800 min-w-[96px] text-center">
              {MONTHS_MG[selectedMonthIdx]} {selectedYear}
            </span>
            <button
              onClick={() => changeMonth(1)}
              className="p-1.5 rounded-lg hover:bg-white text-slate-700 transition"
              aria-label="Volana manaraka"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-4 space-y-4">
        {/* ================= TAB 1: FANDANIANA (Dépenses & Virement interne) ================= */}
        {activeTab === 'fandaniana' && (
          <div className="space-y-4">
            {/* Toggle between Expense & Internal Transfer */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-200/80 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setFandanianaMode('fandaniana')}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition ${
                  fandanianaMode === 'fandaniana'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                + Fandaniana
              </button>
              <button
                type="button"
                onClick={() => setFandanianaMode('famindrana')}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition ${
                  fandanianaMode === 'famindrana'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                ⇄ Famindrana vola
              </button>
            </div>

            {fandanianaMode === 'fandaniana' ? (
              <>
                <form
                  onSubmit={handleAddExpense}
                  className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-800">Hanoratra fandaniana</h2>
                    <span className="text-[11px] font-semibold bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full">
                      Daty: {getTodayISO()}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Vola lany (Ar)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="Ohatra: 15000"
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-teal-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Fanamarihana (Remarque)
                    </label>
                    <input
                      type="text"
                      placeholder="Ohatra: Vary 5kg, Taxibe..."
                      value={expNote}
                      onChange={(e) => setExpNote(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  {/* Wallet Selection */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      Kitapo nialan'ny vola
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {WALLETS.map((w) => {
                        const Icon = w.icon;
                        const active = expWallet === w.id;
                        return (
                          <button
                            type="button"
                            key={w.id}
                            onClick={() => setExpWallet(w.id)}
                            className={`rounded-xl p-2 border text-center flex flex-col items-center gap-1 transition ${
                              active
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            <span className="text-[10px] font-bold leading-tight">{w.label.split(' ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category & Subcategory Selection */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Sokajy
                      </label>
                      <select
                        value={expCatId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setExpCatId(nextId);
                          const found = categories.find((c) => c.id === nextId);
                          setExpSubName(found?.subcategories[0] || '');
                        }}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Zana-tsokajy
                      </label>
                      <select
                        value={expSubName}
                        onChange={(e) => setExpSubName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
                      >
                        {(activeExpCategory?.subcategories || []).map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-2.5 rounded-xl text-sm shadow-sm flex items-center justify-center gap-2 transition"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Tehirizo ny fandaniana
                  </button>
                </form>

                {/* Recent Expenses List */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wide px-1">
                    Fandaniana tamin'ny {MONTHS_MG[selectedMonthIdx]} ({monthExpenses.length})
                  </h3>
                  {monthExpenses.length === 0 ? (
                    <div className="bg-white rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-200">
                      Tsy mbola misy fandaniana voasoratra ho an'ity volana ity.
                    </div>
                  ) : (
                    monthExpenses.map((exp) => {
                      const cat = categories.find((c) => c.id === exp.catId);
                      const w = WALLETS.find((wl) => wl.id === exp.wallet);
                      return (
                        <div
                          key={exp.id}
                          className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{exp.note}</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                {cat?.name || 'Sokajy'} › {exp.subName} • {w?.label.split(' ')[0]} • {exp.date}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-sm font-black text-rose-600">{formatAr(exp.amount)}</p>
                              <div className="flex items-center justify-end gap-2 mt-1">
                                <button
                                  onClick={() =>
                                    setCommentTargetId(commentTargetId === exp.id ? null : exp.id)
                                  }
                                  className="text-slate-400 hover:text-indigo-600"
                                  title="Commentaire en nuage"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                                {isEditor && (
                                  <button
                                    onClick={() => handleDeleteExpense(exp.id)}
                                    className="text-slate-400 hover:text-rose-600"
                                    title="Fafana"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Existing Cloud Comments */}
                          {(exp.comments || []).length > 0 && (
                            <div className="bg-slate-50 rounded-xl p-2 space-y-1">
                              {exp.comments.map((cm) => (
                                <p key={cm.id} className="text-[11px] text-slate-700">
                                  <span className="font-bold text-indigo-700">{cm.author}:</span> {cm.text}
                                </p>
                              ))}
                            </div>
                          )}

                          {/* Add Comment Form */}
                          {commentTargetId === exp.id && (
                            <div className="flex gap-1.5 pt-1">
                              <input
                                type="text"
                                placeholder="Soraty ny hevitrao..."
                                value={commentText}
                                onChange={(e) => setCommentText(e.target.value)}
                                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                              <button
                                onClick={() => handleAddComment(exp.id)}
                                className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
                              >
                                Alefa
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Internal Transfer Form (Virement interne) */}
                <form
                  onSubmit={handleAddTransfer}
                  className="bg-white rounded-2xl p-4 shadow-sm border border-indigo-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-indigo-900">
                      Famindrana vola (Virement interne)
                    </h2>
                    <span className="text-[10px] font-semibold bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-full">
                      Tsy manova tetibola
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Amindrao eo amin'ny <strong>Tanana</strong>, <strong>Mobile Money</strong>, ary <strong>Banky</strong> ny vola nefa tsy miova ny totalin-bola azo ampiasaina mandritra ny volana.
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Avy amin'ny
                      </label>
                      <select
                        value={trFromWallet}
                        onChange={(e) => setTrFromWallet(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
                      >
                        {WALLETS.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Mankany amin'ny
                      </label>
                      <select
                        value={trToWallet}
                        onChange={(e) => setTrToWallet(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
                      >
                        {WALLETS.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Vola afindra (Ar)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="Ohatra: 50000"
                      value={trAmount}
                      onChange={(e) => setTrAmount(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Antony (Remarque)
                    </label>
                    <input
                      type="text"
                      placeholder="Ohatra: Retrait banky, Dépôt Mvola..."
                      value={trNote}
                      onChange={(e) => setTrNote(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 rounded-xl text-sm shadow-sm transition"
                  >
                    Afindra ny vola
                  </button>
                </form>

                {/* Monthly Transfers List */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wide px-1">
                    Famindrana vola tamin'ny {MONTHS_MG[selectedMonthIdx]} ({monthTransfers.length})
                  </h3>
                  {monthTransfers.length === 0 ? (
                    <div className="bg-white rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-200">
                      Tsy mbola misy famindrana vola voasoratra ho an'ity volana ity.
                    </div>
                  ) : (
                    monthTransfers.map((tr) => {
                      const fromW = WALLETS.find((wl) => wl.id === tr.fromWallet);
                      const toW = WALLETS.find((wl) => wl.id === tr.toWallet);
                      return (
                        <div
                          key={tr.id}
                          className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{tr.note}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {fromW?.label.split(' ')[0]} → {toW?.label.split(' ')[0]} • {tr.date}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-black text-indigo-700">
                              {formatAr(tr.amount)}
                            </span>
                            {isEditor && (
                              <button
                                onClick={() => handleDeleteTransfer(tr.id)}
                                className="text-slate-400 hover:text-rose-600"
                                title="Fafana"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ================= TAB 2: TATITRA (Tableau de bord du mois) ================= */}
        {activeTab === 'tatitra' && (
          <div className="space-y-4">
            {/* Export CSV / Google Sheets */}
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-teal-600" />
                  <span className="text-xs font-extrabold text-slate-800">
                    Fisintomana Relevé (CSV / Excel / Sheets)
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleExportCSV('month')}
                  className="bg-teal-600 hover:bg-teal-700 text-white rounded-xl py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Volana ({MONTHS_MG[selectedMonthIdx]})</span>
                </button>
                <button
                  onClick={() => handleExportCSV('all')}
                  className="bg-slate-800 hover:bg-slate-900 text-white rounded-xl py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Rehetra</span>
                </button>
              </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Vola sisa (Caisse t)</p>
                <p className={`text-base font-black mt-1 ${cashRemaining < 0 ? 'text-rose-600' : 'text-teal-700'}`}>
                  {formatAr(cashRemaining)}
                </p>
              </div>
              <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Tahiry 17% (Karama)</p>
                <p className="text-base font-black mt-1 text-indigo-700">{formatAr(minSavings17)}</p>
              </div>
            </div>

            {/* Wallets Breakdown */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold text-slate-700 uppercase">
                  Sisa isaky ny kitapo
                </h2>
                <span className="text-[10px] font-semibold text-slate-400">
                  Reste par portefeuille
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {WALLETS.map((w) => {
                  const Icon = w.icon;
                  const initAlloc = walletAllocations[w.id] || 0;
                  const spentW = walletTotals[w.id] || 0;
                  const netTr = walletTransferNet[w.id] || 0;
                  const remainingW = initAlloc - spentW + netTr;
                  return (
                    <div key={w.id} className={`rounded-xl p-3 border space-y-1.5 ${w.color}`}>
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-[11px] font-extrabold truncate">{w.label.split(' ')[0]}</span>
                        </div>
                      </div>
                      <div className="text-[10px] space-y-0.5 opacity-90">
                        <div className="flex justify-between">
                          <span>Tetibola:</span>
                          <span className="font-semibold">{formatAr(initAlloc)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Fandaniana:</span>
                          <span className="font-semibold text-rose-700">-{formatAr(spentW)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Famindrana:</span>
                          <span className={`font-semibold ${netTr > 0 ? 'text-emerald-700' : netTr < 0 ? 'text-rose-700' : ''}`}>
                            {netTr > 0 ? `+${formatAr(netTr)}` : formatAr(netTr)}
                          </span>
                        </div>
                      </div>
                      <div className="pt-1 border-t border-current/15 flex items-center justify-between">
                        <span className="text-[10px] font-bold">Sisa:</span>
                        <span className={`text-xs font-black ${remainingW < 0 ? 'text-rose-700' : ''}`}>
                          {formatAr(remainingW)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Budget vs Actual per Category */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-extrabold text-slate-700 uppercase px-1">
                Sisa isaky ny sokajy sy zana-tsokajy
              </h2>
              {categories.map((cat) => {
                let catAlloc = 0;
                let catSpent = 0;
                cat.subcategories.forEach((sub) => {
                  catAlloc += Number(currentBudget.allocations?.[cat.id]?.[sub]) || 0;
                  catSpent += Number(spentByCatSub[cat.id]?.[sub]) || 0;
                });
                const catLeft = catAlloc - catSpent;
                const pct = catAlloc > 0 ? Math.min(100, Math.round((catSpent / catAlloc) * 100)) : 0;

                return (
                  <div
                    key={cat.id}
                    className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-800">{cat.name}</span>
                      <span
                        className={`text-xs font-black ${
                          catLeft < 0 ? 'text-rose-600' : 'text-teal-700'
                        }`}
                      >
                        Sisa: {formatAr(catLeft)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${catLeft < 0 ? 'bg-rose-500' : 'bg-teal-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="space-y-1 pt-1">
                      {cat.subcategories.map((sub) => {
                        const subAlloc = Number(currentBudget.allocations?.[cat.id]?.[sub]) || 0;
                        const subSpent = Number(spentByCatSub[cat.id]?.[sub]) || 0;
                        const subLeft = subAlloc - subSpent;
                        return (
                          <div
                            key={sub}
                            className="flex items-center justify-between text-[11px] text-slate-600"
                          >
                            <span>{sub}</span>
                            <span>
                              {formatAr(subSpent)} / {formatAr(subAlloc)}{' '}
                              <strong className={subLeft < 0 ? 'text-rose-600' : 'text-teal-700'}>
                                ({formatAr(subLeft)})
                              </strong>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 3: TETIBOLA (Allocation & Reste Auto) ================= */}
        {activeTab === 'tetibola' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-sm font-extrabold text-slate-800">
                Vola miditra ({MONTHS_MG[selectedMonthIdx]} {selectedYear})
              </h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Karama (Salaire)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    disabled={!isEditor}
                    value={currentBudget.salary || ''}
                    onChange={(e) =>
                      updateCurrentBudget((b) => ({ ...b, salary: Number(e.target.value) || 0 }))
                    }
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Vola miditra hafa
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    disabled={!isEditor}
                    value={currentBudget.otherIncome || ''}
                    onChange={(e) =>
                      updateCurrentBudget((b) => ({
                        ...b,
                        otherIncome: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5 flex items-center justify-between text-xs text-indigo-800">
                <span className="font-semibold">Tahiry farafahakeliny (17% karama ihany)</span>
                <strong className="font-black">{formatAr(minSavings17)}</strong>
              </div>

              <div className="flex justify-between text-xs text-slate-600 pt-1">
                <span>Totaly vola miditra: <strong>{formatAr(totalIncome)}</strong></span>
                <span>Azo zaraina: <strong>{formatAr(availableToAllocate)}</strong></span>
              </div>

              {/* Real-time Reste Auto Display */}
              <div
                className={`rounded-xl p-3 border flex items-center justify-between transition-colors ${
                  isBudgetDepleted
                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                    : 'bg-teal-50 border-teal-200 text-teal-800'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold">Sisa azo zaraina (Reste auto)</p>
                  <p className="text-[10px] opacity-80">Efa voazara: {formatAr(totalAllocated)}</p>
                </div>
                <p className="text-base font-black">
                  {formatAr(remainingToAllocate)}
                </p>
              </div>

              {/* Alert when budget is depleted or exceeded */}
              {isBudgetDepleted && (
                <div className="bg-rose-600 text-white rounded-xl p-3 flex items-start gap-2.5 shadow-sm">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-extrabold">efa lany ny vola azo ampiasaina</p>
                    {remainingToAllocate < 0 && (
                      <p className="text-[11px] text-rose-100 mt-0.5">
                        Mihoatra {formatAr(Math.abs(remainingToAllocate))} ny tetibola napetrakao.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Editable Wallet Allocations (Fitsinjarana kitapo) */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-800">
                    Fitsinjarana kitapo
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    Vola miditra napetraka isaky ny kitapo (Tanana, Mobile Money, Banky)
                  </p>
                </div>
                <span className="text-[11px] font-black text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full">
                  {formatAr(totalWalletAllocated)}
                </span>
              </div>

              <div className="space-y-2.5">
                {WALLETS.map((w) => {
                  const Icon = w.icon;
                  return (
                    <div key={w.id} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`p-1.5 rounded-lg border ${w.color}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-xs font-bold text-slate-700 truncate">
                          {w.label}
                        </span>
                      </div>
                      <input
                        type="number"
                        inputMode="numeric"
                        disabled={!isEditor}
                        value={currentBudget.walletAllocations?.[w.id] ?? ''}
                        onChange={(e) => handleWalletAllocationChange(w.id, e.target.value)}
                        placeholder="0"
                        className="w-28 text-right rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  );
                })}
              </div>

              <div
                className={`rounded-xl p-2.5 border flex items-center justify-between text-xs ${
                  walletRemainingToAssign < 0
                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                    : walletRemainingToAssign === 0 && totalIncome > 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span className="font-semibold">
                  {walletRemainingToAssign < 0
                    ? 'Mihoatra ny vola miditra:'
                    : 'Sisa tsy mbola napetraka:'}
                </span>
                <strong className="font-black">
                  {walletRemainingToAssign < 0
                    ? formatAr(Math.abs(walletRemainingToAssign))
                    : formatAr(walletRemainingToAssign)}
                </strong>
              </div>
            </div>

            {/* Auto-Allocation Proposal Button & Shortcut to Categories */}
            <div className="flex gap-2">
              {isEditor && (
                <button
                  onClick={handleApplyAutoAllocation}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl p-3 flex items-center justify-center gap-2 text-xs font-bold shadow-sm transition"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">Soso-kevitra ({formatMonthLabel(prevMonthKey)})</span>
                </button>
              )}
              <button
                onClick={() => setActiveTab('fikirana')}
                className="px-3.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-bold transition"
                title="Hanitsy sokajy sy zana-tsokajy"
              >
                <Settings className="w-4 h-4" />
                <span>Sokajy</span>
              </button>
            </div>

            {/* Allocation Inputs per Category & Subcategory */}
            <div className="space-y-3">
              {categories.map((cat) => {
                const catTotal = cat.subcategories.reduce(
                  (sum, sub) => sum + (Number(currentBudget.allocations?.[cat.id]?.[sub]) || 0),
                  0
                );
                return (
                  <div
                    key={cat.id}
                    className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2.5"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h3 className="text-xs font-extrabold text-slate-800">{cat.name}</h3>
                      <span className="text-xs font-black text-teal-700">{formatAr(catTotal)}</span>
                    </div>
                    <div className="space-y-2">
                      {cat.subcategories.map((sub) => {
                        const val = currentBudget.allocations?.[cat.id]?.[sub] ?? '';
                        const prevVal = prevMonthSpent[cat.id]?.[sub] || 0;
                        return (
                          <div key={sub} className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-700 truncate">{sub}</p>
                              {prevVal > 0 && (
                                <p className="text-[10px] text-slate-400">
                                  Volana lasa: {formatAr(prevVal)}
                                </p>
                              )}
                            </div>
                            <input
                              type="number"
                              inputMode="numeric"
                              disabled={!isEditor}
                              value={val}
                              onChange={(e) => handleAllocationChange(cat.id, sub, e.target.value)}
                              placeholder="0"
                              className="w-28 text-right rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 4: 5 TAONA (2027 - 2031) ================= */}
        {activeTab === '5taona' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-sm font-extrabold text-slate-800">
                Fivoaran'ny Tetibola (2027 – 2031)
              </h2>
              <p className="text-[11px] text-slate-500">
                Fampitahana ny vola miditra, fandaniana, ary ny tahiry isan-taona.
              </p>

              {/* Simple SVG Bar Chart */}
              <div className="w-full pt-2">
                <svg viewBox="0 0 320 160" className="w-full h-auto overflow-visible">
                  {fiveYearStats.map((st, idx) => {
                    const xBase = idx * 64 + 12;
                    const hInc = Math.max(4, (st.income / maxChartValue) * 110);
                    const hExp = Math.max(4, (st.spent / maxChartValue) * 110);
                    const hSav = Math.max(4, (st.actualSavings / maxChartValue) * 110);
                    return (
                      <g key={st.year}>
                        <rect
                          x={xBase}
                          y={125 - hInc}
                          width="12"
                          height={hInc}
                          rx="3"
                          fill="#0d9488"
                        />
                        <rect
                          x={xBase + 14}
                          y={125 - hExp}
                          width="12"
                          height={hExp}
                          rx="3"
                          fill="#e11d48"
                        />
                        <rect
                          x={xBase + 28}
                          y={125 - hSav}
                          width="12"
                          height={hSav}
                          rx="3"
                          fill="#4f46e5"
                        />
                        <text
                          x={xBase + 20}
                          y="142"
                          textAnchor="middle"
                          className="text-[10px] font-bold fill-slate-700"
                        >
                          {st.year}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <div className="flex justify-center gap-4 text-[10px] font-bold mt-2">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 inline-block" /> Miditra
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-600 inline-block" /> Lany
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" /> Tahiry
                  </span>
                </div>
              </div>
            </div>

            {/* Yearly Cards */}
            <div className="space-y-2.5">
              {fiveYearStats.map((st) => (
                <div
                  key={st.year}
                  className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-black text-slate-800">Taona {st.year}</p>
                    <p className="text-[10px] text-slate-500">
                      Tanjona tahiry 17%: {formatAr(st.savingsTarget)}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-bold text-teal-700">Miditra: {formatAr(st.income)}</p>
                    <p className="font-bold text-rose-600">Lany: {formatAr(st.spent)}</p>
                    <p className="font-black text-indigo-700">Tahiry: {formatAr(st.actualSavings)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= TAB 5: FIKIRANA (Paramètres & Sokajy) ================= */}
        {activeTab === 'fikirana' && (
          <div className="space-y-4">
            {/* Role Selector */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                Anjara asa (Mpanoratra / Mpanaraka)
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setRole('mpanoratra')}
                  className={`rounded-xl p-3 border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    role === 'mpanoratra'
                      ? 'bg-teal-600 border-teal-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  Mpanoratra
                </button>
                <button
                  onClick={() => setRole('mpanaraka')}
                  className={`rounded-xl p-3 border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    role === 'mpanaraka'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <Eye className="w-4 h-4" />
                  Mpanaraka
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Mailaka Google an'ny vady (Mpanaraka)
                </label>
                <input
                  type="email"
                  value={spouseEmail}
                  onChange={(e) => setSpouseEmail(e.target.value)}
                  placeholder="ohatra: vady@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Categories & Subcategories Manager */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-sm font-extrabold text-slate-800">
                Sokajy & Zana-tsokajy (Personnaliser)
              </h2>
              {!isEditor && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                  Ny <strong>Mpanoratra</strong> ihany no afaka manova ny sokajy sy zana-tsokajy.
                </p>
              )}

              {isEditor && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Anaran'ny sokajy vaovao..."
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    onClick={handleAddCategory}
                    className="bg-teal-600 text-white px-3.5 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Ampio
                  </button>
                </div>
              )}

              <div className="space-y-3 pt-1">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {editingCatId === cat.id ? (
                        <div className="flex-1 flex gap-1.5">
                          <input
                            type="text"
                            value={editingCatName}
                            onChange={(e) => setEditingCatName(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                          />
                          <button
                            onClick={() => handleRenameCategory(cat.id)}
                            className="p-1.5 bg-teal-600 text-white rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingCatId(null)}
                            className="p-1.5 bg-slate-300 text-slate-700 rounded-lg"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="text-xs font-extrabold text-slate-800">{cat.name}</span>
                          {isEditor && (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditingCatName(cat.name);
                                }}
                                className="p-1 text-slate-500 hover:text-teal-700"
                                title="Hanova anarana"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteCategory(cat.id)}
                                className="p-1 text-slate-500 hover:text-rose-600"
                                title="Fafana"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Subcategories */}
                    <div className="flex flex-wrap gap-1.5">
                      {cat.subcategories.map((sub) => {
                        const isEditingThis =
                          editingSub && editingSub.catId === cat.id && editingSub.oldName === sub;
                        if (isEditingThis) {
                          return (
                            <div key={sub} className="flex items-center gap-1 bg-white border rounded-lg p-1">
                              <input
                                type="text"
                                value={editingSub.newName}
                                onChange={(e) =>
                                  setEditingSub({ ...editingSub, newName: e.target.value })
                                }
                                className="w-24 text-[11px] px-1 outline-none"
                              />
                              <button
                                onClick={() =>
                                  handleRenameSubcategory(cat.id, sub, editingSub.newName)
                                }
                                className="text-teal-600"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => setEditingSub(null)}
                                className="text-slate-400"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        }
                        return (
                          <span
                            key={sub}
                            className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            {sub}
                            {isEditor && (
                              <>
                                <button
                                  onClick={() =>
                                    setEditingSub({ catId: cat.id, oldName: sub, newName: sub })
                                  }
                                  className="text-slate-400 hover:text-teal-600 ml-0.5"
                                >
                                  <Edit3 className="w-2.5 h-2.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteSubcategory(cat.id, sub)}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </>
                            )}
                          </span>
                        );
                      })}
                    </div>

                    {isEditor && (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          placeholder="Zana-tsokajy vaovao..."
                          value={newSubInputs[cat.id] || ''}
                          onChange={(e) =>
                            setNewSubInputs((prev) => ({ ...prev, [cat.id]: e.target.value }))
                          }
                          className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] bg-white"
                        />
                        <button
                          onClick={() => handleAddSubcategory(cat.id)}
                          className="bg-slate-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold"
                        >
                          + Ampio
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
                {/* Bouton de déconnexion sécurisée */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2">
        <p className="text-xs text-slate-500">
          Kaonty mifandray : <span className="font-medium text-slate-700">{auth.currentUser?.email}</span>
        </p>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="w-full py-2.5 px-4 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-xl text-sm flex items-center justify-center gap-2 transition"
        >
          Hivoaka amin'ny kaonty (Se déconnecter)
        </button>
      </div>
</div>
        )}
      </main>

      {/* Floating Sticky Bar for Reste Auto on Tetibola Tab */}
      {activeTab === 'tetibola' && (
        <div className="fixed bottom-16 left-0 right-0 z-20 px-4 pointer-events-none">
          <div
            className={`max-w-lg mx-auto rounded-2xl px-4 py-2.5 shadow-lg border flex items-center justify-between pointer-events-auto transition-colors ${
              isBudgetDepleted
                ? 'bg-rose-600 border-rose-700 text-white'
                : 'bg-slate-900 border-slate-800 text-white'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isBudgetDepleted && <AlertCircle className="w-4 h-4 shrink-0 text-rose-200" />}
              <div className="min-w-0">
                <p className="text-[10px] font-medium opacity-80 truncate">
                  {isBudgetDepleted ? 'efa lany ny vola azo ampiasaina' : 'Sisa azo zaraina (Reste auto)'}
                </p>
                <p className="text-xs font-black">
                  {remainingToAllocate < 0
                    ? `Mihoatra: ${formatAr(Math.abs(remainingToAllocate))}`
                    : formatAr(remainingToAllocate)}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold bg-white/15 px-2 py-1 rounded-lg shrink-0">
              Voazara: {formatAr(totalAllocated)}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        <div className="max-w-lg mx-auto grid grid-cols-5 h-16">
          {[
            { id: 'fandaniana', label: 'Fandaniana', icon: PlusCircle },
            { id: 'tatitra', label: 'Tatitra', icon: PieChart },
            { id: 'tetibola', label: 'Tetibola', icon: Wallet },
            { id: '5taona', label: '5 Taona', icon: BarChart3 },
            { id: 'fikirana', label: 'Fikirana', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                  active ? 'text-teal-700' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5px]' : ''}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
