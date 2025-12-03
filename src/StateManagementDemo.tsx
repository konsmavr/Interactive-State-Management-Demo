import React, { useState, useEffect, useCallback } from "react";
import { AlertCircle, RefreshCw, CheckCircle, Loader } from "lucide-react";

// Type Definitions
interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
}

interface QueryState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  isFetching: boolean;
}

interface MutationState {
  isLoading: boolean;
  error: string | null;
  isSuccess: boolean;
}

interface UseQueryOptions {
  staleTime?: number;
}

interface UseMutationOptions<TVariables, TContext> {
  onMutate?: (variables: TVariables) => TContext;
  onSuccess?: (data: TVariables) => void;
  onError?: (error: Error, variables: TVariables, context: TContext) => void;
}

// Simulated API with delay
const api = {
  fetchProducts: (): Promise<Product[]> =>
    new Promise((resolve) => {
      setTimeout(
        () =>
          resolve([
            { id: "1", name: "Laptop", price: 999, stock: 5 },
            { id: "2", name: "Mouse", price: 29, stock: 50 },
            { id: "3", name: "Keyboard", price: 79, stock: 30 },
          ]),
        1000
      );
    }),

  updateProduct: (product: Product): Promise<Product> =>
    new Promise((resolve, reject) => {
      setTimeout(() => {
        if (Math.random() > 0.2) {
          // 80% success rate
          resolve(product);
        } else {
          reject(new Error("Network error"));
        }
      }, 800);
    }),
};

// Custom hook simulating TanStack Query behavior
function useQuery<T>(
  key: string,
  queryFn: () => Promise<T>,
  options: UseQueryOptions = {}
) {
  const [state, setState] = useState<QueryState<T>>({
    data: null,
    isLoading: true,
    error: null,
    isFetching: false,
  });

  const [cache, setCache] = useState<{ data?: T; timestamp?: number }>({});
  const staleTime = options.staleTime || 0;

  const fetch = useCallback(
    async (background = false) => {
      setState((prev) => ({
        ...prev,
        isLoading: !background,
        isFetching: true,
        error: null,
      }));

      try {
        const data = await queryFn();
        const now = Date.now();
        setCache({ data, timestamp: now });
        setState({ data, isLoading: false, error: null, isFetching: false });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        setState((prev) => ({
          ...prev,
          error: errorMessage,
          isLoading: false,
          isFetching: false,
        }));
      }
    },
    [queryFn]
  );

  useEffect(() => {
    const cached = cache.data;
    const isStale =
      !cache.timestamp || Date.now() - cache.timestamp > staleTime;

    if (cached && !isStale) {
      setState({
        data: cached,
        isLoading: false,
        error: null,
        isFetching: false,
      });
    } else if (cached) {
      setState({
        data: cached,
        isLoading: false,
        error: null,
        isFetching: false,
      });
      fetch(true); // Background refetch
    } else {
      fetch();
    }
  }, [fetch, cache, staleTime]);

  return { ...state, refetch: () => fetch() };
}

// Custom mutation hook with optimistic updates
function useMutation<TVariables, TContext = unknown>(
  mutationFn: (variables: TVariables) => Promise<TVariables>,
  options: UseMutationOptions<TVariables, TContext> = {}
) {
  const [state, setState] = useState<MutationState>({
    isLoading: false,
    error: null,
    isSuccess: false,
  });

  const mutate = async (variables: TVariables) => {
    setState({ isLoading: true, error: null, isSuccess: false });

    // Optimistic update
    const context = options.onMutate?.(variables);

    try {
      const data = await mutationFn(variables);
      setState({ isLoading: false, error: null, isSuccess: true });
      options.onSuccess?.(data);
      return data;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      setState({ isLoading: false, error: errorMessage, isSuccess: false });
      options.onError?.(error as Error, variables, context as TContext);
      throw error;
    }
  };

  return { ...state, mutate };
}

// Simple client state store
interface UIState {
  theme: "light" | "dark";
  sidebarOpen: boolean;
  filter: "all" | "low" | "high";
}

function createStore<T>(initialState: T) {
  let state = initialState;
  const listeners = new Set<(state: T) => void>();

  return {
    getState: () => state,
    setState: (update: Partial<T> | ((state: T) => T)) => {
      state =
        typeof update === "function" ? update(state) : { ...state, ...update };
      listeners.forEach((listener) => listener(state));
    },
    subscribe: (listener: (state: T) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const uiStore = createStore<UIState>({
  theme: "light",
  sidebarOpen: false,
  filter: "all",
});

function useStore<T, S>(
  store: ReturnType<typeof createStore<T>>,
  selector: (state: T) => S = (s) => s as unknown as S
) {
  const [state, setState] = useState(() => selector(store.getState()));

  useEffect(() => {
    const unsubscribe = store.subscribe((newState) => {
      setState(selector(newState));
    });

    return () => {
      unsubscribe(); // ignore its boolean return
    };
  }, [store, selector]);

  return state;
}

export default function StateManagementDemo() {
  const [products, setProducts] = useState<Product[]>([]);
  const theme = useStore(uiStore, (s) => s.theme);
  const filter = useStore(uiStore, (s) => s.filter);

  // Fetch products (server state)
  const { data, isLoading, error, refetch, isFetching } = useQuery<Product[]>(
    "products",
    api.fetchProducts,
    { staleTime: 30000 }
  );

  useEffect(() => {
    if (data) setProducts(data);
  }, [data]);

  // Update mutation with optimistic updates
  const updateMutation = useMutation<Product, { previous: Product[] }>(
    (product) => api.updateProduct(product),
    {
      onMutate: (newProduct) => {
        const previous = products;
        setProducts((prev) =>
          prev.map((p) => (p.id === newProduct.id ? newProduct : p))
        );
        return { previous };
      },
      onError: (err, variables, context) => {
        setProducts(context.previous);
      },
      onSuccess: () => {
        refetch();
      },
    }
  );

  const handleUpdateStock = (id: string) => {
    const product = products.find((p) => p.id === id);
    if (product) {
      updateMutation.mutate({ ...product, stock: product.stock + 5 });
    }
  };

  const filteredProducts = products.filter((p) => {
    if (filter === "low") return p.stock < 20;
    if (filter === "high") return p.stock >= 20;
    return true;
  });

  const isDark = theme === "dark";

  return (
    <div
      className={`min-h-screen p-8 ${
        isDark ? "bg-gray-900 text-white" : "bg-gray-50 text-gray-900"
      }`}
    >
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">Advanced State Management Demo</h1>
          <button
            onClick={() =>
              uiStore.setState({ theme: isDark ? "light" : "dark" })
            }
            className={`px-4 py-2 rounded-lg ${
              isDark ? "bg-gray-700" : "bg-gray-200"
            }`}
          >
            {isDark ? "☀️" : "🌙"} Toggle Theme
          </button>
        </div>

        {/* Concepts Overview */}
        <div
          className={`p-6 rounded-lg mb-8 ${
            isDark ? "bg-gray-800" : "bg-white"
          }`}
        >
          <h2 className="text-xl font-semibold mb-4">What You're Seeing:</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex items-start gap-2">
              <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Server State:</strong> Products fetched from API with
                automatic caching (30s stale time)
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Client State:</strong> Theme and filter stored locally
                (not from API)
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Optimistic Updates:</strong> UI updates instantly, rolls
                back on error
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Background Refetch:</strong> Serves cached data while
                updating in background
              </span>
            </li>
          </ul>
        </div>

        {/* Controls */}
        <div
          className={`p-4 rounded-lg mb-6 ${
            isDark ? "bg-gray-800" : "bg-white"
          }`}
        >
          <div className="flex flex-wrap gap-4 items-center">
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
                isDark
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-blue-500 hover:bg-blue-600"
              } text-white disabled:opacity-50`}
            >
              <RefreshCw
                className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`}
              />
              Refetch Data
            </button>

            <div className="flex gap-2">
              {(["all", "low", "high"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => uiStore.setState({ filter: f })}
                  className={`px-4 py-2 rounded-lg ${
                    filter === f
                      ? isDark
                        ? "bg-purple-600"
                        : "bg-purple-500 text-white"
                      : isDark
                      ? "bg-gray-700"
                      : "bg-gray-200"
                  }`}
                >
                  {f === "low"
                    ? "Low Stock"
                    : f === "high"
                    ? "High Stock"
                    : "All"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Status */}
        {isFetching && (
          <div
            className={`p-4 rounded-lg mb-4 flex items-center gap-3 ${
              isDark
                ? "bg-blue-900/30 border border-blue-700"
                : "bg-blue-50 border border-blue-200"
            }`}
          >
            <Loader className="w-5 h-5 animate-spin text-blue-500" />
            <span>Background refetching...</span>
          </div>
        )}

        {updateMutation.error && (
          <div
            className={`p-4 rounded-lg mb-4 flex items-center gap-3 ${
              isDark
                ? "bg-red-900/30 border border-red-700"
                : "bg-red-50 border border-red-200"
            }`}
          >
            <AlertCircle className="w-5 h-5 text-red-500" />
            <span>Update failed: {updateMutation.error} (rolled back)</span>
          </div>
        )}

        {/* Products */}
        {isLoading ? (
          <div
            className={`p-8 rounded-lg text-center ${
              isDark ? "bg-gray-800" : "bg-white"
            }`}
          >
            <Loader className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-500" />
            <p>Loading products...</p>
          </div>
        ) : error ? (
          <div
            className={`p-8 rounded-lg text-center ${
              isDark ? "bg-gray-800" : "bg-white"
            }`}
          >
            <AlertCircle className="w-8 h-8 mx-auto mb-4 text-red-500" />
            <p>Error: {error}</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                className={`p-6 rounded-lg ${
                  isDark ? "bg-gray-800" : "bg-white"
                } shadow-sm`}
              >
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-xl font-semibold">{product.name}</h3>
                    <p className="text-2xl font-bold text-green-500">
                      ${product.price}
                    </p>
                  </div>
                  <div
                    className={`px-3 py-1 rounded-full text-sm font-medium ${
                      product.stock < 20
                        ? "bg-red-100 text-red-700"
                        : "bg-green-100 text-green-700"
                    }`}
                  >
                    Stock: {product.stock}
                  </div>
                </div>

                <button
                  onClick={() => handleUpdateStock(product.id)}
                  disabled={updateMutation.isLoading}
                  className={`w-full px-4 py-2 rounded-lg ${
                    isDark
                      ? "bg-green-600 hover:bg-green-700"
                      : "bg-green-500 hover:bg-green-600"
                  } text-white disabled:opacity-50`}
                >
                  {updateMutation.isLoading
                    ? "⏳ Updating..."
                    : "+ Add 5 Stock (Optimistic)"}
                </button>
                <p className="text-xs mt-2 opacity-60">
                  Click to see optimistic update. 20% chance to fail and
                  rollback.
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div
          className={`mt-8 p-6 rounded-lg ${
            isDark ? "bg-gray-800" : "bg-white"
          }`}
        >
          <h3 className="font-semibold mb-2">Try This:</h3>
          <ol className="list-decimal list-inside space-y-1 text-sm opacity-80">
            <li>
              Click "Add Stock" - notice the instant UI update (optimistic)
            </li>
            <li>
              Try multiple times to trigger the 20% failure rate (rolls back)
            </li>
            <li>Use filters - this is client state, no refetch needed</li>
            <li>
              Toggle theme - persisted in local store, separate from server data
            </li>
            <li>
              Click refetch within 30s - serves cache, refetches in background
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
