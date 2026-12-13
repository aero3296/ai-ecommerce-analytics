import type { Plan } from "../lib/query.ts";

const BASE: Plan = {
  group: "product",
  metric: "net",
  sort: "desc",
  limit: 50,
  minOrders: 0,
  operator: "none",
  threshold: 0,
  start: "2026-11-01",
  end: "2026-11-30",
};

const plan = (overrides: Partial<Plan> = {}): Plan => ({
  ...BASE,
  ...overrides,
});

export const cases: { question: string; expected: Plan | null }[] = [
  // Total (all 8 metrics)
  {
    question: "2026年11月全店总净销售额是多少",
    expected: plan({ group: "total", metric: "net" }),
  },
  {
    question: "2026年11月11日当天整体实付金额总计多少元",
    expected: plan({
      group: "total",
      metric: "paid",
      start: "2026-11-11",
      end: "2026-11-11",
    }),
  },
  {
    question: "11月1日到11月15日全店累计退款金额是多少",
    expected: plan({
      group: "total",
      metric: "refund",
      start: "2026-11-01",
      end: "2026-11-15",
    }),
  },
  {
    question: "11月16日至11月30日全店一共有多少笔订单",
    expected: plan({
      group: "total",
      metric: "orders",
      start: "2026-11-16",
      end: "2026-11-30",
    }),
  },
  {
    question: "2026年11月全店总共有多少笔退款订单",
    expected: plan({ group: "total", metric: "returned" }),
  },
  {
    question: "11月1日到11月11日全店总共卖出了多少件商品",
    expected: plan({
      group: "total",
      metric: "qty",
      start: "2026-11-01",
      end: "2026-11-11",
    }),
  },
  {
    question: "2026年11月全店整体客单价是多少元",
    expected: plan({ group: "total", metric: "average" }),
  },
  {
    question: "11月20日到11月30日全店整体退款率是多少",
    expected: plan({
      group: "total",
      metric: "rate",
      start: "2026-11-20",
      end: "2026-11-30",
    }),
  },

  // Product
  {
    question: "2026年11月净销售额排名前10的商品",
    expected: plan({ group: "product", metric: "net", limit: 10 }),
  },
  {
    question: "11月1日到11月11日实付金额最高的商品是哪一个",
    expected: plan({
      group: "product",
      metric: "paid",
      limit: 1,
      start: "2026-11-01",
      end: "2026-11-11",
    }),
  },
  {
    question: "2026年11月退款金额超过2000元的商品有哪些，按退款金额从高到低排",
    expected: plan({
      group: "product",
      metric: "refund",
      operator: "gt",
      threshold: 2000,
    }),
  },
  {
    question:
      "11月1日到11月7日各商品的订单量从高到低排名，仅显示订单量不少于30单的商品",
    expected: plan({
      group: "product",
      metric: "orders",
      operator: "gte",
      threshold: 30,
      start: "2026-11-01",
      end: "2026-11-07",
    }),
  },
  {
    question: "2026年11月退款订单数最多的前5个商品",
    expected: plan({ group: "product", metric: "returned", limit: 5 }),
  },
  {
    question: "11月10日到11月20日销量最低的5个商品",
    expected: plan({
      group: "product",
      metric: "qty",
      sort: "asc",
      limit: 5,
      start: "2026-11-10",
      end: "2026-11-20",
    }),
  },
  {
    question: "2026年11月订单数至少20单的商品中，客单价最高的前8个",
    expected: plan({
      group: "product",
      metric: "average",
      minOrders: 20,
      limit: 8,
    }),
  },
  {
    question: "2026年11月订单量不少于15单的商品里，退款率高于12%的有哪些",
    expected: plan({
      group: "product",
      metric: "rate",
      minOrders: 15,
      operator: "gt",
      threshold: 12,
    }),
  },
  {
    question: "11月16日到11月30日订单数至少10单且退款率最低的商品是哪个",
    expected: plan({
      group: "product",
      metric: "rate",
      sort: "asc",
      limit: 1,
      minOrders: 10,
      start: "2026-11-16",
      end: "2026-11-30",
    }),
  },
  {
    question: "2026年11月净销售额低于500元的商品，按净销售额从低到高排序",
    expected: plan({
      group: "product",
      metric: "net",
      sort: "asc",
      operator: "lt",
      threshold: 500,
    }),
  },
  {
    question: "11月5日到11月12日销量小于等于10件的商品有哪些",
    expected: plan({
      group: "product",
      metric: "qty",
      operator: "lte",
      threshold: 10,
      start: "2026-11-05",
      end: "2026-11-12",
    }),
  },
  {
    question: "2026年11月订单数达到50单的商品中，客单价不低于300元的有哪些",
    expected: plan({
      group: "product",
      metric: "average",
      minOrders: 50,
      operator: "gte",
      threshold: 300,
    }),
  },
  {
    question: "11月11日当天实付金额排名前20的商品",
    expected: plan({
      group: "product",
      metric: "paid",
      limit: 20,
      start: "2026-11-11",
      end: "2026-11-11",
    }),
  },
  {
    question:
      "2026年11月订单数至少5单的商品中，退款率不超过5%的前15个商品，按退款率从低到高排",
    expected: plan({
      group: "product",
      metric: "rate",
      sort: "asc",
      limit: 15,
      minOrders: 5,
      operator: "lte",
      threshold: 5,
    }),
  },

  // Category
  {
    question: "2026年11月各品类的净销售额排名",
    expected: plan({ group: "category", metric: "net" }),
  },
  {
    question: "11月1日到11月15日实付金额排名前3的品类",
    expected: plan({
      group: "category",
      metric: "paid",
      limit: 3,
      start: "2026-11-01",
      end: "2026-11-15",
    }),
  },
  {
    question: "2026年11月哪个品类的退款金额最高",
    expected: plan({ group: "category", metric: "refund", limit: 1 }),
  },
  {
    question: "11月24日到11月30日各品类订单数从高到低统计",
    expected: plan({
      group: "category",
      metric: "orders",
      start: "2026-11-24",
      end: "2026-11-30",
    }),
  },
  {
    question: "2026年11月退款订单数大于50单的品类有哪些",
    expected: plan({
      group: "category",
      metric: "returned",
      operator: "gt",
      threshold: 50,
    }),
  },
  {
    question: "11月12日到11月18日商品销量最少的品类是哪个",
    expected: plan({
      group: "category",
      metric: "qty",
      sort: "asc",
      limit: 1,
      start: "2026-11-12",
      end: "2026-11-18",
    }),
  },
  {
    question: "2026年11月订单数不少于100单的品类中，客单价从高到低排列",
    expected: plan({ group: "category", metric: "average", minOrders: 100 }),
  },
  {
    question: "2026年11月订单数至少30单的品类中，退款率不低于10%的品类有哪些",
    expected: plan({
      group: "category",
      metric: "rate",
      minOrders: 30,
      operator: "gte",
      threshold: 10,
    }),
  },
  {
    question: "11月1日到11月11日净销售额大于等于50000元的品类",
    expected: plan({
      group: "category",
      metric: "net",
      operator: "gte",
      threshold: 50000,
      start: "2026-11-01",
      end: "2026-11-11",
    }),
  },
  {
    question: "2026年11月退款金额小于1000元的品类，按退款金额从低到高看",
    expected: plan({
      group: "category",
      metric: "refund",
      sort: "asc",
      operator: "lt",
      threshold: 1000,
    }),
  },

  // Day
  {
    question: "按日期顺序查看2026年11月每天的净销售额走势",
    expected: plan({ group: "day", metric: "net", sort: "time" }),
  },
  {
    question: "按天顺序统计11月1日到11月15日每日订单数趋势",
    expected: plan({
      group: "day",
      metric: "orders",
      sort: "time",
      start: "2026-11-01",
      end: "2026-11-15",
    }),
  },
  {
    question: "2026年11月哪一天的实付金额最高",
    expected: plan({ group: "day", metric: "paid", limit: 1 }),
  },
  {
    question: "2026年11月退款金额排名前5的是哪几天",
    expected: plan({ group: "day", metric: "refund", limit: 5 }),
  },
  {
    question: "11月16日到11月30日销量最低的3天是哪几天",
    expected: plan({
      group: "day",
      metric: "qty",
      sort: "asc",
      limit: 3,
      start: "2026-11-16",
      end: "2026-11-30",
    }),
  },
  {
    question: "按日期顺序看11月1日到11月20日每天的退款率变化",
    expected: plan({
      group: "day",
      metric: "rate",
      sort: "time",
      start: "2026-11-01",
      end: "2026-11-20",
    }),
  },
  {
    question:
      "2026年11月单日订单数至少20单的日期中，客单价高于250元的是哪几天，按日期顺序展示",
    expected: plan({
      group: "day",
      metric: "average",
      sort: "time",
      minOrders: 20,
      operator: "gt",
      threshold: 250,
    }),
  },
  {
    question:
      "2026年11月退款订单数不超过5单的日期有哪些，按退款订单数从低到高排",
    expected: plan({
      group: "day",
      metric: "returned",
      sort: "asc",
      operator: "lte",
      threshold: 5,
    }),
  },

  // Weekday
  {
    question: "2026年11月按星期一到星期日顺序查看每周几的净销售额",
    expected: plan({ group: "weekday", metric: "net", sort: "time" }),
  },
  {
    question: "2026年11月星期几的订单数最多",
    expected: plan({ group: "weekday", metric: "orders", limit: 1 }),
  },
  {
    question: "11月1日到11月21日按星期统计实付金额，从高到低排序",
    expected: plan({
      group: "weekday",
      metric: "paid",
      start: "2026-11-01",
      end: "2026-11-21",
    }),
  },
  {
    question: "2026年11月星期几的退款率最低",
    expected: plan({ group: "weekday", metric: "rate", sort: "asc", limit: 1 }),
  },
  {
    question: "2026年11月按星期顺序看每周几的净客单价走势",
    expected: plan({ group: "weekday", metric: "average", sort: "time" }),
  },
  {
    question: "11月8日到11月28日销量高于100件的是周几，按销量从高到低排",
    expected: plan({
      group: "weekday",
      metric: "qty",
      operator: "gt",
      threshold: 100,
      start: "2026-11-08",
      end: "2026-11-28",
    }),
  },

  // Unsupported (10 cases)
  {
    question: "2026年10月各品类的净销售额排名",
    expected: null,
  },
  {
    question: "2026年12月1日到12月10日的总实付金额是多少",
    expected: null,
  },
  {
    question: "2026年10月25日到11月5日每天的订单数趋势",
    expected: null,
  },
  {
    question: "2026年11月各品类的毛利率和成本总额是多少",
    expected: null,
  },
  {
    question: "预测2026年12月全店的净销售额会达到多少",
    expected: null,
  },
  {
    question: "2026年11月商品详情页的访客数和下单转化率是多少",
    expected: null,
  },
  {
    question: "2026年11月底各商品的剩余库存量还有多少件",
    expected: null,
  },
  {
    question: "2026年11月复购用户的男女比例和好评率统计",
    expected: null,
  },
  {
    question: "2026年11月按品类和星期交叉统计实付金额",
    expected: null,
  },
  {
    question: "2026年11月每个商品在每一天的销量明细表",
    expected: null,
  },
];
